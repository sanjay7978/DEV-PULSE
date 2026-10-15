import type { ErrorCode } from "@/lib/errors";
import { type AnalysisResult, analysisResultSchema, apiErrorSchema } from "@/lib/schemas";

export class AnalyzeError extends Error {
  constructor(
    message: string,
    public readonly code: ErrorCode | "NETWORK_ERROR" | "BAD_RESPONSE",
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
  GITHUB_USER_NOT_FOUND: () => "No GitHub account exists with that username.",
  SERVICE_UNAVAILABLE: () => "Analysis is temporarily unavailable. Please try again later.",
  RATE_LIMITED: (retryAfter) => `You've reached the analysis limit. Try again ${formatWait(retryAfter)}.`,
  GITHUB_RATE_LIMITED: (retryAfter) => `GitHub's API limit was reached. Try again ${formatWait(retryAfter)}.`,
  GITHUB_TIMEOUT: () => "GitHub took too long to respond. Please try again.",
};

/** Calls POST /api/analyze and validates the response against the shared schema. */
export async function requestAnalysis(username: string): Promise<AnalysisResult> {
  let response: Response;
  try {
    response = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username }),
    });
  } catch {
    throw new AnalyzeError("Network error. Check your connection and try again.", "NETWORK_ERROR");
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
    const { code, message, retryAfterSeconds } = parsed.data.error;
    throw new AnalyzeError(FRIENDLY_MESSAGES[code]?.(retryAfterSeconds) ?? message, code);
  }

  const parsed = analysisResultSchema.safeParse(data);
  if (!parsed.success) throw new AnalyzeError("The server returned an invalid analysis.", "BAD_RESPONSE");
  return parsed.data;
}
