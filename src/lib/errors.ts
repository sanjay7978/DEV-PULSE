export const ERROR_CODES = [
  "UNAUTHORIZED",
  "FORBIDDEN",
  "INVALID_JSON",
  "VALIDATION_ERROR",
  "NOT_FOUND",
  "CONFLICT",
  "RATE_LIMITED",
  "GITHUB_USER_NOT_FOUND",
  "GITHUB_ORGANIZATION",
  "REPORT_NOT_FOUND",
  "GITHUB_RATE_LIMITED",
  "GITHUB_FORBIDDEN",
  "GITHUB_TIMEOUT",
  "GITHUB_API_ERROR",
  "CODING_PROFILE_NOT_FOUND",
  "CODING_PROFILE_UNAVAILABLE",
  "SERVICE_UNAVAILABLE",
  "INTERNAL_ERROR",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

/** An error that is safe to show to the client: message and code are user-facing. */
export class AppError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
    public readonly code: ErrorCode,
    public readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "AppError";
  }
}
