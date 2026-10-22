import type { z } from "zod";
import type { ErrorCode } from "@/lib/errors";
import { apiErrorSchema } from "@/lib/schemas";

/** Browser-side calls to the hiring API. Errors carry the server's user-safe message. */

export class HireApiError extends Error {
  constructor(
    message: string,
    public readonly code: ErrorCode | "NETWORK_ERROR" | "BAD_RESPONSE",
    public readonly status: number,
  ) {
    super(message);
    this.name = "HireApiError";
  }
}

export async function hireRequest<T>(
  url: string,
  { method, body, schema }: { method: "POST" | "PATCH" | "DELETE"; body?: unknown; schema?: z.ZodType<T> },
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new HireApiError("Couldn't reach the server. Check your connection and try again.", "NETWORK_ERROR", 0);
  }

  if (!response.ok) {
    const parsed = apiErrorSchema.safeParse(await response.json().catch(() => null));
    if (parsed.success) throw new HireApiError(parsed.data.error.message, parsed.data.error.code, response.status);
    throw new HireApiError("Something went wrong. Please try again.", "BAD_RESPONSE", response.status);
  }
  if (!schema) return undefined as T;
  const parsed = schema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new HireApiError("The server sent an unexpected response.", "BAD_RESPONSE", response.status);
  return parsed.data;
}

export function errorMessage(error: unknown): string {
  return error instanceof HireApiError ? error.message : "Something went wrong. Please try again.";
}
