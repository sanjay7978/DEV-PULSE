import { ZodError } from "zod";
import { AppError, type ErrorCode } from "@/lib/errors";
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

/** Converts any thrown value into a typed error response. Unknown errors are logged, never echoed. */
export function errorResponse(error: unknown): Response {
  if (error instanceof AppError) {
    return jsonError(error.code, error.message, error.statusCode, {
      retryAfterSeconds: error.retryAfterSeconds,
      headers: error.retryAfterSeconds ? { "Retry-After": String(error.retryAfterSeconds) } : undefined,
    });
  }
  if (error instanceof ZodError) {
    return jsonError("VALIDATION_ERROR", error.issues[0]?.message ?? "Invalid request", 400, {
      details: error.flatten(),
    });
  }
  console.error("Unhandled API error", error);
  return jsonError("INTERNAL_ERROR", "An unexpected error occurred", 500);
}
