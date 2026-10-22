import { ZodError } from "zod";
import { AppError, type ErrorCode } from "@/lib/errors";
import { type Logger, logger } from "@/lib/logger";
import type { ApiErrorResponse } from "@/lib/schemas";

export function jsonError(
  code: ErrorCode,
  message: string,
  status: number,
  options: { headers?: HeadersInit; retryAfterSeconds?: number; details?: unknown } = {},
): Response {
  const body: ApiErrorResponse = {
    error: {
      code,
      message,
      ...(options.retryAfterSeconds !== undefined ? { retryAfterSeconds: options.retryAfterSeconds } : {}),
      ...(options.details !== undefined ? { details: options.details } : {}),
    },
  };
  return Response.json(body, { status, headers: options.headers });
}

/** Maps any thrown value to a user-safe error body and status. Unknown errors are logged, never echoed. */
export function toApiError(error: unknown, log: Logger = logger): { status: number; error: ApiErrorResponse["error"] } {
  if (error instanceof AppError) {
    return {
      status: error.statusCode,
      error: {
        code: error.code,
        message: error.message,
        ...(error.retryAfterSeconds !== undefined ? { retryAfterSeconds: error.retryAfterSeconds } : {}),
      },
    };
  }
  if (error instanceof ZodError) {
    return {
      status: 400,
      error: { code: "VALIDATION_ERROR", message: error.issues[0]?.message ?? "Invalid request", details: error.flatten() },
    };
  }
  log.error("unhandled_api_error", { error });
  return { status: 500, error: { code: "INTERNAL_ERROR", message: "An unexpected error occurred" } };
}

/** Converts any thrown value into a typed error response. */
export function errorResponse(error: unknown, log: Logger = logger): Response {
  const { status, error: body } = toApiError(error, log);
  return jsonError(body.code, body.message, status, {
    retryAfterSeconds: body.retryAfterSeconds,
    details: body.details,
    headers: body.retryAfterSeconds ? { "Retry-After": String(body.retryAfterSeconds) } : undefined,
  });
}

/** Parses a JSON request body, turning malformed JSON into a 400. Validate the result with zod. */
export async function readJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new AppError("Request body must be valid JSON", 400, "INVALID_JSON");
  }
}
