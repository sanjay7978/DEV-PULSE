import { randomUUID } from "node:crypto";

/**
 * Dependency-free structured logger. Each call writes one JSON line to
 * stdout/stderr, which Vercel's log viewer (and any log drain) can filter by
 * field. Fields are flat and explicit: never log tokens, cookies, emails, or
 * IP addresses. GitHub usernames and internal user ids are fine.
 * Server-only: never import from a client component.
 */

export type LogLevel = "info" | "warn" | "error";
export type LogFields = Record<string, unknown>;

export interface Logger {
  info(event: string, fields?: LogFields): void;
  warn(event: string, fields?: LogFields): void;
  error(event: string, fields?: LogFields): void;
  child(fields: LogFields): Logger;
}

/** Errors don't survive JSON.stringify (all their fields are non-enumerable). */
export function serializeError(error: unknown): LogFields {
  if (!(error instanceof Error)) return { message: String(error) };
  const extra = error as Error & { code?: unknown; statusCode?: unknown; status?: unknown };
  return {
    name: error.name,
    message: error.message,
    ...(extra.code !== undefined ? { code: extra.code } : {}),
    ...(extra.statusCode !== undefined ? { status: extra.statusCode } : extra.status !== undefined ? { status: extra.status } : {}),
    ...(error.stack ? { stack: error.stack.split("\n").slice(0, 6).join("\n") } : {}),
  };
}

function normalize(fields: LogFields): LogFields {
  return Object.fromEntries(
    Object.entries(fields)
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => [key, value instanceof Error ? serializeError(value) : value]),
  );
}

type Sink = (level: LogLevel, line: string) => void;

const defaultSink: Sink = (level, line) => {
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
};

let sink: Sink = defaultSink;

/** Test hook: capture log lines instead of printing them. Returns a restore function. */
export function setLogSink(next: Sink): () => void {
  sink = next;
  return () => {
    sink = defaultSink;
  };
}

export function createLogger(context: LogFields = {}): Logger {
  const write = (level: LogLevel, event: string, fields: LogFields = {}) => {
    const entry = { level, time: new Date().toISOString(), event, ...normalize(context), ...normalize(fields) };
    let line: string;
    try {
      line = JSON.stringify(entry);
    } catch {
      line = JSON.stringify({ level, time: entry.time, event, logError: "unserializable fields" });
    }
    sink(level, line);
  };
  return {
    info: (event, fields) => write("info", event, fields),
    warn: (event, fields) => write("warn", event, fields),
    error: (event, fields) => write("error", event, fields),
    child: (fields) => createLogger({ ...context, ...fields }),
  };
}

export const logger = createLogger();

/** Vercel sets x-vercel-id on every request; reuse it so our logs line up with the platform's. */
export function requestIdFrom(request: Request): string {
  const header = request.headers.get("x-vercel-id") ?? request.headers.get("x-request-id");
  return header && header.length <= 128 ? header : randomUUID();
}

/**
 * Wraps a route handler: gives it a logger tagged with a request id and the
 * route name, sets `X-Request-Id` on the response, and logs one `request`
 * line with status and latency. For streamed responses the latency is
 * time-to-headers; the stream logs its own completion event.
 */
export function withRequestLogging<Context>(
  route: string,
  handler: (request: Request, log: Logger, context: Context) => Promise<Response>,
): (request: Request, context: Context) => Promise<Response> {
  return async (request, context) => {
    const started = performance.now();
    const requestId = requestIdFrom(request);
    const log = logger.child({ requestId, route });
    let status = 500;
    try {
      const response = await handler(request, log, context);
      status = response.status;
      try {
        response.headers.set("X-Request-Id", requestId);
      } catch {
        // Some responses (e.g. Response.redirect) have immutable headers.
      }
      return response;
    } catch (error) {
      log.error("unhandled_error", { error });
      throw error;
    } finally {
      log[status >= 500 ? "error" : "info"]("request", {
        method: request.method,
        status,
        durationMs: Math.round(performance.now() - started),
      });
    }
  };
}
