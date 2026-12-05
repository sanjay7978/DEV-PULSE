import type { ErrorCode } from "@/lib/errors";
import {
  type AnalysisResult,
  type AnalysisStage,
  analysisEventSchema,
  analysisResultSchema,
  apiErrorSchema,
} from "@/lib/schemas";

export class AnalyzeError extends Error {
  constructor(
    message: string,
    public readonly code: ErrorCode | "NETWORK_ERROR" | "BAD_RESPONSE",
    public readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "AnalyzeError";
  }
}

function formatWait(seconds: number | undefined): string {
  if (!seconds) return "later";
  if (seconds < 90) return `in ${seconds} seconds`;
  return `in about ${Math.ceil(seconds / 60)} minutes`;
}

const FRIENDLY_MESSAGES: Partial<Record<ErrorCode, (retryAfter?: number) => string>> = {
  UNAUTHORIZED: () => "Your session has expired. Please sign in again.",
  GITHUB_USER_NOT_FOUND: () => "No GitHub account exists with that username. Check the spelling and try again.",
  GITHUB_ORGANIZATION: () => "That's an organization account. DevPulse analyzes personal GitHub profiles.",
  SERVICE_UNAVAILABLE: () => "Analysis is temporarily unavailable. Please try again later.",
  ANON_LIMIT: () => "You've used today's free analysis. Sign in to analyze more profiles.",
  RATE_LIMITED: (retryAfter) => `You've reached the analysis limit. Try again ${formatWait(retryAfter)}.`,
  GITHUB_RATE_LIMITED: (retryAfter) => `GitHub's API limit was reached. Try again ${formatWait(retryAfter)}.`,
  GITHUB_TIMEOUT: () => "GitHub took too long to respond. Please try again.",
};

function toAnalyzeError(error: { code: ErrorCode; message: string; retryAfterSeconds?: number }): AnalyzeError {
  return new AnalyzeError(FRIENDLY_MESSAGES[error.code]?.(error.retryAfterSeconds) ?? error.message, error.code, error.retryAfterSeconds);
}

/** Reads the NDJSON progress stream until a result or error event arrives. */
async function readStream(body: ReadableStream<Uint8Array>, onStage: (stage: AnalysisStage) => void): Promise<AnalysisResult> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    const lines = buffer.split("\n");
    buffer = done ? "" : (lines.pop() ?? "");
    for (const line of lines) {
      if (!line.trim()) continue;
      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(line);
      } catch {
        throw new AnalyzeError("The server sent a malformed progress update.", "BAD_RESPONSE");
      }
      const event = analysisEventSchema.safeParse(parsedJson);
      if (!event.success) throw new AnalyzeError("The server returned an invalid analysis.", "BAD_RESPONSE");
      if (event.data.type === "stage") onStage(event.data.stage);
      else if (event.data.type === "result") return event.data.result;
      else throw toAnalyzeError(event.data.error);
    }
    if (done) throw new AnalyzeError("The analysis ended unexpectedly. Please try again.", "BAD_RESPONSE");
  }
}

/**
 * Calls POST /api/analyze. Cache hits come back as plain JSON; fresh analyses
 * stream NDJSON progress events, reported through `onStage`.
 */
export async function requestAnalysis(
  username: string,
  onStage: (stage: AnalysisStage) => void = () => {},
  { insights, refresh }: { insights?: "ai" | "rules"; refresh?: boolean } = {},
): Promise<AnalysisResult> {
  let response: Response;
  try {
    response = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, ...(insights ? { insights } : {}), ...(refresh ? { refresh } : {}) }),
    });
  } catch {
    throw new AnalyzeError("Network error. Check your connection and try again.", "NETWORK_ERROR");
  }

  if (response.ok && response.body && response.headers.get("content-type")?.includes("application/x-ndjson")) {
    try {
      return await readStream(response.body, onStage);
    } catch (error) {
      if (error instanceof AnalyzeError) throw error;
      throw new AnalyzeError("The connection dropped during analysis. Please try again.", "NETWORK_ERROR");
    }
  }

  // Platform errors (e.g. a 504 timeout page) are HTML, not JSON.
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new AnalyzeError(
      response.status === 504
        ? "The analysis took too long. Please try again."
        : `The server returned an unexpected response (HTTP ${response.status}).`,
      "BAD_RESPONSE",
    );
  }

  if (!response.ok) {
    const parsed = apiErrorSchema.safeParse(data);
    if (!parsed.success) throw new AnalyzeError(`Request failed (HTTP ${response.status}).`, "BAD_RESPONSE");
    throw toAnalyzeError(parsed.data.error);
  }

  const parsed = analysisResultSchema.safeParse(data);
  if (!parsed.success) throw new AnalyzeError("The server returned an invalid analysis.", "BAD_RESPONSE");
  return parsed.data;
}
