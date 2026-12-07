import { afterEach, describe, expect, it, vi } from "vitest";
import demo from "@/lib/__tests__/fixtures/sample-report.json";
import { AnalyzeError, requestAnalysis } from "@/lib/analyze-client";

function ndjsonResponse(lines: unknown[], { chunkSize = 7 } = {}): Response {
  const text = lines.map((line) => JSON.stringify(line)).join("\n") + "\n";
  const bytes = new TextEncoder().encode(text);
  // Split into small chunks so events straddle chunk boundaries, as on a real network.
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (let index = 0; index < bytes.length; index += chunkSize) controller.enqueue(bytes.slice(index, index + chunkSize));
      controller.close();
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson" } });
}

afterEach(() => vi.unstubAllGlobals());

describe("requestAnalysis", () => {
  it("reports stages in order and returns the streamed result", async () => {
    vi.stubGlobal("fetch", vi.fn(async () =>
      ndjsonResponse([
        { type: "stage", stage: "fetching" },
        { type: "stage", stage: "detecting" },
        { type: "stage", stage: "scoring" },
        { type: "stage", stage: "insights" },
        { type: "result", result: demo },
      ]),
    ));
    const stages: string[] = [];
    const result = await requestAnalysis("sanjay7978", (stage) => stages.push(stage));
    expect(stages).toEqual(["fetching", "detecting", "scoring", "insights"]);
    expect(result.score).toBe(demo.score);
  });

  it("turns a streamed error event into a friendly AnalyzeError", async () => {
    vi.stubGlobal("fetch", vi.fn(async () =>
      ndjsonResponse([
        { type: "stage", stage: "fetching" },
        { type: "error", error: { code: "GITHUB_RATE_LIMITED", message: "raw", retryAfterSeconds: 120 } },
      ]),
    ));
    await expect(requestAnalysis("x")).rejects.toMatchObject({ code: "GITHUB_RATE_LIMITED", message: expect.stringContaining("about 2 minutes") });
  });

  it("fails clearly when the stream ends without a result", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ndjsonResponse([{ type: "stage", stage: "fetching" }])));
    await expect(requestAnalysis("x")).rejects.toBeInstanceOf(AnalyzeError);
  });

  it("accepts plain JSON for cache hits", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ ...demo, meta: { ...demo.meta, cached: true } })));
    expect((await requestAnalysis("x")).meta.cached).toBe(true);
  });

  it("maps error responses and non-JSON platform errors", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: { code: "GITHUB_USER_NOT_FOUND", message: "nope" } }, { status: 404 })));
    await expect(requestAnalysis("x")).rejects.toMatchObject({ code: "GITHUB_USER_NOT_FOUND" });

    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>504</html>", { status: 504 })));
    await expect(requestAnalysis("x")).rejects.toMatchObject({ code: "BAD_RESPONSE", message: expect.stringContaining("too long") });
  });
});
