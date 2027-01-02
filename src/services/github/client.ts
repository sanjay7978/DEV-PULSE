import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import { getGitHubEnv } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";

const GRAPHQL_ENDPOINT = "https://api.github.com/graphql";

interface GraphQLError {
  type?: string;
  message: string;
  path?: Array<string | number>;
}

interface GraphQLResponse<T> {
  data?: T | null;
  errors?: GraphQLError[];
}

export interface GraphQLResult<T> {
  data: T;
  /** Non-fatal errors, e.g. NOT_FOUND for one aliased field. */
  errors: GraphQLError[];
}

export interface GitHubRequestOptions {
  signal?: AbortSignal;
  onRequest?: () => void;
  onGraphQLCost?: (cost: number) => void;
  /** False when the caller has a smaller query to fall back to, which beats repeating the one that failed. */
  retry?: boolean;
  /** Shared by one analysis: once GitHub says to back off, no further request is sent. */
  backOff?: { error: AppError | null };
}

const rateLimitCostSchema = z.object({ rateLimit: z.object({ cost: z.number() }) });

/** A 502 or timeout: a smaller query may still work. */
export function isTransient(error: unknown): boolean {
  return error instanceof AppError && (error.code === "GITHUB_API_ERROR" || error.code === "GITHUB_TIMEOUT");
}

export function isRateLimited(error: unknown): boolean {
  return error instanceof AppError && error.code === "GITHUB_RATE_LIMITED";
}

function timeoutError(): AppError {
  return new AppError("GitHub took too long to respond", 504, "GITHUB_TIMEOUT");
}

function rateLimited(retryAfterSeconds: number): AppError {
  return new AppError("GitHub's API rate limit was reached. Please try again later.", 503, "GITHUB_RATE_LIMITED", retryAfterSeconds);
}

function secondsUntil(resetEpoch: string | null): number {
  const reset = Number(resetEpoch);
  return Number.isFinite(reset) && reset > 0 ? Math.max(1, Math.ceil(reset - Date.now() / 1_000)) : 60;
}

/** A healthy batch answers in about 4 s; one that takes longer usually ends in a 502 after 11 s. */
export const SLOW_REQUEST_MS = 6_000;

/**
 * Runs `whole`, and `smaller` (the same work in smaller requests) as soon as
 * `whole` fails or takes longer than SLOW_REQUEST_MS. A slow request keeps
 * running, so it still wins if it answers first; the loser is cancelled.
 */
export async function orSmaller<T>(whole: (options: GitHubRequestOptions) => Promise<T>, smaller: (options: GitHubRequestOptions) => Promise<T>, options: GitHubRequestOptions): Promise<T> {
  const loser = new AbortController();
  const shared = { ...options, signal: options.signal ? AbortSignal.any([options.signal, loser.signal]) : loser.signal };
  const failed = Symbol("failed");
  const slow = Symbol("slow");
  const first = whole({ ...shared, retry: false }).catch((error: unknown) => {
    if (isTransient(error) || isRateLimited(error)) return failed;
    throw error;
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const early = await Promise.race([first, new Promise<typeof slow>((resolve) => { timer = setTimeout(() => resolve(slow), SLOW_REQUEST_MS); })]);
    if (early !== slow && early !== failed) return early as T;
    const second = smaller(shared);
    if (early === failed) return await second;
    return await Promise.race([second, first.then((result) => (result === failed ? second : (result as T)))]);
  } finally {
    clearTimeout(timer);
    loser.abort();
  }
}

/**
 * Minimal GitHub GraphQL client. GraphQL requires authentication, so
 * GITHUB_TOKEN is mandatory. Errors map to user-safe AppErrors.
 */
export async function githubGraphQL<T>(query: string, variables: Record<string, unknown>, timeoutMs = 20_000, options: GitHubRequestOptions = {}): Promise<GraphQLResult<T>> {
  try {
    return await githubGraphQLOnce<T>(query, variables, timeoutMs, options);
  } catch (error) {
    // GitHub's GraphQL gateway returns transient 502s under load; retry once.
    if (options.retry !== false && !options.signal?.aborted && error instanceof AppError && error.code === "GITHUB_API_ERROR" && error.statusCode === 502) {
      await delay(500 + Math.random() * 500, undefined, { signal: options.signal }).catch(() => { throw timeoutError(); });
      return githubGraphQLOnce<T>(query, variables, timeoutMs, options);
    }
    throw error;
  }
}

async function githubGraphQLOnce<T>(query: string, variables: Record<string, unknown>, timeoutMs: number, options: GitHubRequestOptions): Promise<GraphQLResult<T>> {
  if (options.signal?.aborted) throw timeoutError();
  if (options.backOff?.error) throw options.backOff.error;
  const token = getGitHubEnv().GITHUB_TOKEN;
  if (!token) {
    logger.error("github_token_missing", { hint: "Set GITHUB_TOKEN; the GraphQL API requires one." });
    throw new AppError("GitHub analysis is temporarily unavailable", 503, "SERVICE_UNAVAILABLE");
  }

  const attemptTimeout = AbortSignal.timeout(timeoutMs);
  const signal = options.signal ? AbortSignal.any([options.signal, attemptTimeout]) : attemptTimeout;
  let response: Response;
  try {
    options.onRequest?.();
    response = await fetch(GRAPHQL_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "User-Agent": "dev-pulse",
      },
      body: JSON.stringify({ query, variables }),
      signal,
      cache: "no-store",
    });
  } catch (error) {
    if (signal.aborted || (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError"))) {
      throw timeoutError();
    }
    throw new AppError("GitHub could not be reached", 502, "GITHUB_API_ERROR");
  }

  if (response.status === 401) {
    logger.error("github_token_rejected", { status: 401, hint: "Rotate GITHUB_TOKEN." });
    throw new AppError("GitHub analysis is temporarily unavailable", 503, "SERVICE_UNAVAILABLE");
  }
  // Secondary limits (too much at once) are a 403 with Retry-After and no quota headers; retrying makes them last longer.
  if (response.status === 429 || (response.status === 403 && (response.headers.has("retry-after") || response.headers.get("x-ratelimit-remaining") === "0"))) {
    const error = rateLimited(Number(response.headers.get("retry-after")) || secondsUntil(response.headers.get("x-ratelimit-reset")));
    if (options.backOff) options.backOff.error = error;
    throw error;
  }
  if (!response.ok) {
    throw new AppError("GitHub API request failed", 502, "GITHUB_API_ERROR");
  }

  let payload: GraphQLResponse<T>;
  try {
    payload = (await response.json()) as GraphQLResponse<T>;
  } catch {
    if (signal.aborted) throw timeoutError();
    // GitHub occasionally truncates large responses under load; treat as a retryable 502.
    throw new AppError("GitHub API request failed", 502, "GITHUB_API_ERROR");
  }
  const cost = rateLimitCostSchema.safeParse(payload.data);
  if (cost.success) options.onGraphQLCost?.(cost.data.rateLimit.cost);
  const errors = payload.errors ?? [];
  if (errors.some((error) => error.type === "RATE_LIMITED")) {
    const error = rateLimited(secondsUntil(response.headers.get("x-ratelimit-reset")));
    if (options.backOff) options.backOff.error = error;
    throw error;
  }
  if (!payload.data) {
    if (errors.some((error) => error.type === "INSUFFICIENT_SCOPES")) {
      // A query field needs a token scope we don't ask for. This is a code bug, not a user error.
      logger.error("github_insufficient_scopes", { messages: errors.map((error) => error.message) });
      throw new AppError("GitHub analysis is temporarily unavailable", 503, "SERVICE_UNAVAILABLE");
    }
    logger.error("github_no_data", { messages: errors.map((error) => error.message) });
    throw new AppError("GitHub API request failed", 502, "GITHUB_API_ERROR");
  }
  return { data: payload.data, errors };
}

/**
 * Account type via REST, which works with a token that has no scopes.
 * (Selecting Organization fields in GraphQL requires read:org.)
 * Returns null when no account exists.
 */
export async function getAccountType(login: string, options: GitHubRequestOptions = {}): Promise<"User" | "Organization" | null> {
  if (options.signal?.aborted) throw timeoutError();
  if (options.backOff?.error) throw options.backOff.error;
  const token = getGitHubEnv().GITHUB_TOKEN;
  const attemptTimeout = AbortSignal.timeout(10_000);
  const signal = options.signal ? AbortSignal.any([options.signal, attemptTimeout]) : attemptTimeout;
  let response: Response;
  try {
    options.onRequest?.();
    response = await fetch(`https://api.github.com/users/${encodeURIComponent(login)}`, {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "dev-pulse",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      signal,
      cache: "no-store",
    });
  } catch (error) {
    if (signal.aborted || (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError"))) {
      throw timeoutError();
    }
    throw new AppError("GitHub could not be reached", 502, "GITHUB_API_ERROR");
  }
  if (response.status === 404) return null;
  const retryAfter = response.headers.get("retry-after");
  if (response.status === 429 || (response.status === 403 && (retryAfter !== null || response.headers.get("x-ratelimit-remaining") === "0"))) {
    throw rateLimited(Number(retryAfter) || secondsUntil(response.headers.get("x-ratelimit-reset")));
  }
  if (!response.ok) throw new AppError("GitHub account lookup is temporarily unavailable", 503, "SERVICE_UNAVAILABLE");

  const body = z.object({ type: z.enum(["Organization", "User", "Bot"]) }).safeParse(await response.json().catch(() => null));
  if (signal.aborted) throw timeoutError();
  if (!body.success) throw new AppError("GitHub account lookup returned an unexpected response", 502, "GITHUB_API_ERROR");
  return body.data.type === "Organization" ? "Organization" : "User";
}

const commitSchema = z.object({ commit: z.object({ message: z.string() }).optional(), files: z.array(z.object({ filename: z.string(), status: z.string(), previous_filename: z.string().optional(), patch: z.string().optional() })).default([]) });
export type CommitFile = z.infer<typeof commitSchema>["files"][number];
const treeSchema = z.object({ tree: z.array(z.object({ path: z.string(), type: z.string() })), truncated: z.boolean() });

/** A REST read of one repo, for what GraphQL can't answer. */
async function repoRest<T>(path: string, schema: z.ZodType<T>, options: GitHubRequestOptions): Promise<T> {
  if (options.signal?.aborted) throw timeoutError();
  if (options.backOff?.error) throw options.backOff.error;
  const token = getGitHubEnv().GITHUB_TOKEN;
  const attemptTimeout = AbortSignal.timeout(10_000);
  const signal = options.signal ? AbortSignal.any([options.signal, attemptTimeout]) : attemptTimeout;
  let response: Response;
  let body: unknown;
  try {
    options.onRequest?.();
    response = await fetch(`https://api.github.com/repos/${path}`, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "dev-pulse", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      signal,
      cache: "no-store",
    });
    body = await response.json().catch(() => null);
  } catch {
    if (signal.aborted) throw timeoutError();
    throw new AppError("GitHub could not be reached", 502, "GITHUB_API_ERROR");
  }
  const retryAfter = response.headers.get("retry-after");
  if (response.status === 429 || (response.status === 403 && (retryAfter !== null || response.headers.get("x-ratelimit-remaining") === "0"))) {
    const error = rateLimited(Number(retryAfter) || secondsUntil(response.headers.get("x-ratelimit-reset")));
    if (options.backOff) options.backOff.error = error;
    throw error;
  }
  const parsed = schema.safeParse(body);
  if (!response.ok || !parsed.success) throw new AppError("GitHub API request failed", 502, "GITHUB_API_ERROR");
  return parsed.data;
}

const repoPath = (owner: string, repo: string) => `${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

/** A commit's message and the files it changed (the first 300), with their diffs: GraphQL has neither diffs nor renames. */
export async function getCommit(owner: string, repo: string, commit: string, options: GitHubRequestOptions = {}): Promise<{ message: string; files: CommitFile[] }> {
  const { commit: details, files } = await repoRest(`${repoPath(owner, repo)}/commits/${commit}?per_page=300`, commitSchema, options);
  return { message: details?.message ?? "", files };
}

/** Every file path on the default branch, or null when GitHub cut the listing short. */
export async function getFilePaths(owner: string, repo: string, options: GitHubRequestOptions = {}): Promise<string[] | null> {
  const { tree, truncated } = await repoRest(`${repoPath(owner, repo)}/git/trees/HEAD?recursive=1`, treeSchema, options);
  return truncated ? null : tree.filter((entry) => entry.type === "blob").map((entry) => entry.path);
}
