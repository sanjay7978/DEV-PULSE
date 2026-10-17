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
export type LlmStreamChunk = { type: "text"; text: string } | { type: "usage"; usage: LlmUsage };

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
  ) {
    super(message);
    this.name = "ProviderError";
  }
}

/** Parses a provider's JSON body; a truncated or non-JSON body is a retryable failure. */
export async function readJson<T>(response: Response, provider: string): Promise<T> {
  try {
    return (await response.json()) as T;
  } catch {
    throw new ProviderError(`${provider} returned a malformed response body`, true);
  }
}

export async function providerFetch(url: string, init: RequestInit, provider: string): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    throw new ProviderError(`${provider} ${timedOut ? "timed out" : "unreachable"}`, true);
  }
  if (!response.ok) {
    // Drain the body without echoing it: provider error bodies can contain request details.
    await response.text().catch(() => undefined);
    const retryable = response.status === 429 || response.status >= 500;
    throw new ProviderError(`${provider} returned HTTP ${response.status}`, retryable, response.status);
  }
  return response;
}
