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

function rateLimited(retryAfterSeconds: number): AppError {
  return new AppError("GitHub's API rate limit was reached. Please try again later.", 503, "GITHUB_RATE_LIMITED", retryAfterSeconds);
}

function secondsUntil(resetEpoch: string | null): number {
  const reset = Number(resetEpoch);
  return Number.isFinite(reset) && reset > 0 ? Math.max(1, Math.ceil(reset - Date.now() / 1_000)) : 60;
}

/**
 * Minimal GitHub GraphQL client. GraphQL requires authentication, so
 * GITHUB_TOKEN is mandatory. Errors map to user-safe AppErrors.
 */
export async function githubGraphQL<T>(query: string, variables: Record<string, unknown>, timeoutMs = 20_000): Promise<GraphQLResult<T>> {
  try {
    return await githubGraphQLOnce<T>(query, variables, timeoutMs);
  } catch (error) {
    // GitHub's GraphQL gateway returns transient 502s under load; retry once.
    if (error instanceof AppError && error.code === "GITHUB_API_ERROR" && error.statusCode === 502) {
      await new Promise((resolve) => setTimeout(resolve, 500 + Math.random() * 500));
      return githubGraphQLOnce<T>(query, variables, timeoutMs);
    }
    throw error;
  }
}

async function githubGraphQLOnce<T>(query: string, variables: Record<string, unknown>, timeoutMs: number): Promise<GraphQLResult<T>> {
  const token = getGitHubEnv().GITHUB_TOKEN;
  if (!token) {
    logger.error("github_token_missing", { hint: "Set GITHUB_TOKEN; the GraphQL API requires one." });
    throw new AppError("GitHub analysis is temporarily unavailable", 503, "SERVICE_UNAVAILABLE");
  }

  let response: Response;
  try {
    response = await fetch(GRAPHQL_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "User-Agent": "dev-pulse",
      },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
  } catch (error) {
    if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
      throw new AppError("GitHub took too long to respond", 504, "GITHUB_TIMEOUT");
    }
    throw new AppError("GitHub could not be reached", 502, "GITHUB_API_ERROR");
  }

  if (response.status === 401) {
    logger.error("github_token_rejected", { status: 401, hint: "Rotate GITHUB_TOKEN." });
    throw new AppError("GitHub analysis is temporarily unavailable", 503, "SERVICE_UNAVAILABLE");
  }
  if (response.status === 429 || (response.status === 403 && response.headers.get("x-ratelimit-remaining") === "0")) {
    throw rateLimited(Number(response.headers.get("retry-after")) || secondsUntil(response.headers.get("x-ratelimit-reset")));
  }
  if (!response.ok) {
    throw new AppError("GitHub API request failed", 502, "GITHUB_API_ERROR");
  }

  let payload: GraphQLResponse<T>;
  try {
    payload = (await response.json()) as GraphQLResponse<T>;
  } catch {
    // GitHub occasionally truncates large responses under load; treat as a retryable 502.
    throw new AppError("GitHub API request failed", 502, "GITHUB_API_ERROR");
  }
  const errors = payload.errors ?? [];
  if (errors.some((error) => error.type === "RATE_LIMITED")) {
    throw rateLimited(secondsUntil(response.headers.get("x-ratelimit-reset")));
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
export async function getAccountType(login: string): Promise<"User" | "Organization" | null> {
  const token = getGitHubEnv().GITHUB_TOKEN;
  try {
    const response = await fetch(`https://api.github.com/users/${encodeURIComponent(login)}`, {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "dev-pulse",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
    if (!response.ok) return null;
    const body = (await response.json()) as { type?: string };
    return body.type === "Organization" ? "Organization" : "User";
  } catch {
    return null;
  }
}
