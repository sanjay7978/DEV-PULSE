import type { EngineResult, ProfileInput } from "@/engine";

export interface InsightsInput {
  profile: ProfileInput;
  engine: EngineResult;
}

export interface LlmRequest {
  system: string;
  user: string;
  signal: AbortSignal;
  /** Gemini responseSchema (OpenAPI subset). OpenRouter relies on JSON mode instead. */
  responseSchema?: object;
}

export interface LlmUsage {
  inputTokens?: number;
  outputTokens?: number;
}

export interface LlmResponse {
  text: string;
  model: string;
  usage: LlmUsage;
}

export interface LlmStreamRequest {
  system: string;
  user: string;
  signal: AbortSignal;
}

/** A streamed answer arrives as text deltas, optionally followed by token usage. */
export type LlmStreamChunk = { type: "text"; text: string } | { type: "usage"; usage: LlmUsage; model?: string };

export interface LlmProvider {
  name: "gemini" | "openrouter";
  /** Structured (JSON) generation. */
  generate(request: LlmRequest): Promise<LlmResponse>;
  /** Free-text generation streamed as it's produced. */
  stream(request: LlmStreamRequest): AsyncGenerator<LlmStreamChunk>;
}

/** Thrown by providers. `retryable` is true for 429, 5xx, and timeouts. */
export class ProviderError extends Error {
  constructor(
    message: string,
    public readonly retryable: boolean,
    public readonly status?: number,
    /** Set when the provider's quota is used up for a while (e.g. a daily limit): skip it until then. */
    public readonly cooldownMs?: number,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}

/** A 429 with a retry delay longer than this is a quota, not a burst: don't retry, cool down. */
const LONG_RETRY_MS = 60_000;
/** Cooldown when a daily limit is reported without a reset time. */
const DEFAULT_DAILY_COOLDOWN_MS = 60 * 60 * 1_000;
/** How long to skip a router whose upstream providers all failed (see upstreamFailure). */
const UPSTREAM_COOLDOWN_MS = 5 * 60 * 1_000;

/**
 * OpenRouter answers 404 with "Provider returned error" when every upstream
 * behind a model list is down or has withdrawn the endpoint. Retrying at once
 * fails the same way, so the caller should cool the provider down briefly.
 * A 404 for an unknown model id has a different message and stays a plain error.
 */
export function upstreamFailure(status: number, body: string): boolean {
  return status === 404 && /provider returned error/i.test(body);
}

interface QuotaErrorBody {
  error?: {
    message?: string;
    details?: Array<{ retryDelay?: string; violations?: Array<{ quotaId?: string }> }>;
  };
}

/**
 * Reads a 429 to tell a short burst limit (retry once) from an exhausted
 * quota (skip this provider until it resets). Understands Gemini's
 * QuotaFailure/RetryInfo details and OpenRouter's per-day message and
 * X-RateLimit-Reset header. Returns the cooldown in ms, or undefined for a
 * short, retryable limit. The body is parsed, never logged.
 */
export function quotaCooldownMs(body: string, headers: Headers, now = Date.now()): number | undefined {
  let parsed: QuotaErrorBody = {};
  try {
    parsed = JSON.parse(body) as QuotaErrorBody;
  } catch {
    // Not JSON: fall through to headers.
  }
  const details = parsed.error?.details ?? [];
  const daily =
    details.some((detail) => detail.violations?.some((violation) => /PerDay/i.test(violation.quotaId ?? ""))) ||
    /per[- ]day/i.test(parsed.error?.message ?? "");

  const delays: number[] = [];
  for (const detail of details) {
    const match = /^(\d+(?:\.\d+)?)s$/.exec(detail.retryDelay ?? "");
    if (match) delays.push(Number(match[1]) * 1_000);
  }
  const retryAfter = Number(headers.get("retry-after"));
  if (Number.isFinite(retryAfter) && retryAfter > 0) delays.push(retryAfter * 1_000);
  const reset = Number(headers.get("x-ratelimit-reset"));
  // OpenRouter sends an epoch timestamp in milliseconds.
  if (Number.isFinite(reset) && reset > now) delays.push(reset - now);

  const delay = delays.length > 0 ? Math.max(...delays) : undefined;
  if (daily) return Math.max(delay ?? DEFAULT_DAILY_COOLDOWN_MS, LONG_RETRY_MS);
  return delay !== undefined && delay > LONG_RETRY_MS ? delay : undefined;
}

const isAbort = (error: unknown) => error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");

/**
 * Parses a provider's JSON body; a truncated or non-JSON body is a retryable
 * failure. The request's signal also covers the body, and OpenRouter sends
 * headers right away and the body only when the model is done, so an abort
 * here is a timeout, not a malformed body.
 */
export async function readJson<T>(response: Response, provider: string): Promise<T> {
  try {
    return (await response.json()) as T;
  } catch (error) {
    if (isAbort(error)) throw new ProviderError(`${provider} timed out`, true);
    throw new ProviderError(`${provider} returned a malformed response body`, true);
  }
}

export async function providerFetch(url: string, init: RequestInit, provider: string): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch (error) {
    throw new ProviderError(`${provider} ${isAbort(error) ? "timed out" : "unreachable"}`, true);
  }
  if (!response.ok) {
    // Read the body only to classify the error; never echo it, since provider error bodies can contain request details.
    const body = await response.text().catch(() => "");
    if (response.status === 429) {
      const cooldownMs = quotaCooldownMs(body, response.headers);
      if (cooldownMs !== undefined) {
        throw new ProviderError(`${provider} quota exhausted (HTTP 429)`, false, 429, cooldownMs);
      }
    }
    if (upstreamFailure(response.status, body)) {
      throw new ProviderError(`${provider} upstream providers unavailable (HTTP 404)`, false, 404, UPSTREAM_COOLDOWN_MS);
    }
    const retryable = response.status === 429 || response.status >= 500;
    throw new ProviderError(`${provider} returned HTTP ${response.status}`, retryable, response.status);
  }
  return response;
}
