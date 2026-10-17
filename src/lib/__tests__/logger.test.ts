import { afterEach, describe, expect, it } from "vitest";
import { AppError } from "@/lib/errors";
import { createLogger, type LogLevel, setLogSink, withRequestLogging } from "@/lib/logger";

let restore: (() => void) | undefined;
afterEach(() => restore?.());

function capture() {
  const lines: { level: LogLevel; entry: Record<string, unknown> }[] = [];
  restore = setLogSink((level, line) => lines.push({ level, entry: JSON.parse(line) }));
  return lines;
}

describe("logger", () => {
  it("writes one JSON line with context, fields, and a timestamp", () => {
    const lines = capture();
    createLogger({ route: "analyze" }).child({ requestId: "r1" }).info("analysis", { score: 72, skipped: undefined });
    expect(lines).toHaveLength(1);
    expect(lines[0].level).toBe("info");
    expect(lines[0].entry).toMatchObject({ level: "info", event: "analysis", route: "analyze", requestId: "r1", score: 72 });
    expect(lines[0].entry).not.toHaveProperty("skipped");
    expect(Date.parse(String(lines[0].entry.time))).not.toBeNaN();
  });

  it("serializes errors, including AppError code and status", () => {
    const lines = capture();
    createLogger().error("failed", { error: new AppError("GitHub took too long", 504, "GITHUB_TIMEOUT") });
    expect(lines[0].entry.error).toMatchObject({ name: "AppError", message: "GitHub took too long", code: "GITHUB_TIMEOUT", status: 504 });
  });

  it("survives unserializable fields", () => {
    const lines = capture();
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    createLogger().info("weird", { circular });
    expect(lines[0].entry).toMatchObject({ event: "weird", logError: "unserializable fields" });
  });
});

describe("withRequestLogging", () => {
  it("tags the response with a request id and logs status and latency", async () => {
    const lines = capture();
    const handler = withRequestLogging("test", async (_request, log) => {
      log.info("inside");
      return Response.json({ ok: true }, { status: 201 });
    });
    const response = await handler(new Request("http://localhost/api/test", { headers: { "x-vercel-id": "iad1::abc" } }), undefined);

    expect(response.headers.get("X-Request-Id")).toBe("iad1::abc");
    expect(lines.map((line) => line.entry.event)).toEqual(["inside", "request"]);
    expect(lines[0].entry).toMatchObject({ requestId: "iad1::abc", route: "test" });
    expect(lines[1].entry).toMatchObject({ method: "GET", status: 201, route: "test" });
    expect(typeof lines[1].entry.durationMs).toBe("number");
  });

  it("logs a thrown error as a 500 and rethrows it", async () => {
    const lines = capture();
    const handler = withRequestLogging("test", async () => {
      throw new Error("boom");
    });
    await expect(handler(new Request("http://localhost/api/test"), undefined)).rejects.toThrow("boom");
    expect(lines.map((line) => [line.level, line.entry.event])).toEqual([
      ["error", "unhandled_error"],
      ["error", "request"],
    ]);
    expect(String(lines[1].entry.requestId)).toMatch(/^[0-9a-f-]{36}$/);
  });
});
