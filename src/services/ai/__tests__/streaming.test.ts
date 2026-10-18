import { afterEach, describe, expect, it, vi } from "vitest";
import { type AttemptLog, streamWithFallback } from "@/services/ai/fallback";
import { createGeminiProvider } from "@/services/ai/gemini";
import { createOpenRouterProvider } from "@/services/ai/openrouter";
import { readSse } from "@/services/ai/sse";
import { type LlmProvider, type LlmStreamChunk, ProviderError } from "@/services/ai/types";

function streamOf(...parts: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const part of parts) controller.enqueue(encoder.encode(part));
      controller.close();
    },
  });
}

async function collect<T>(iterable: AsyncIterable<T>): Promise<T[]> {
  const items: T[] = [];
  for await (const item of iterable) items.push(item);
  return items;
}

afterEach(() => vi.unstubAllGlobals());

describe("readSse", () => {
  it("yields data payloads across chunk boundaries and line endings", async () => {
    const events = await collect(readSse(streamOf('data: {"a":', '1}\n\n: comment\r\nevent: x\r\ndata: two\r\ndata: lines\r\n\r\n', "data: last"), "Test"));
    expect(events).toEqual(['{"a":1}', "two\nlines", "last"]);
  });

  it("rejects a missing body", async () => {
    await expect(collect(readSse(null, "Test"))).rejects.toBeInstanceOf(ProviderError);
  });
});

describe("provider streams", () => {
  it("parses Gemini's alt=sse stream with usage", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          streamOf(
            'data: {"candidates":[{"content":{"parts":[{"text":"Hello "}]}}]}\n\n',
            'data: {"candidates":[{"content":{"parts":[{"text":"world"}]}}],"usageMetadata":{"promptTokenCount":12,"candidatesTokenCount":3}}\n\n',
          ),
        ),
      ),
    );
    const chunks = await collect(createGeminiProvider("key", "gemini-2.5-flash").stream({ system: "s", user: "u", signal: AbortSignal.timeout(1_000) }));
    expect(chunks).toEqual([
      { type: "text", text: "Hello " },
      { type: "text", text: "world" },
      { type: "usage", usage: { inputTokens: 12, outputTokens: 3 }, model: "gemini-2.5-flash" },
    ]);
  });

  it("parses OpenRouter's stream and stops at [DONE]", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          streamOf(
            ': OPENROUTER PROCESSING\n\n',
            'data: {"model":"google/gemma-4-31b-it:free","choices":[{"delta":{"content":"Hi"}}]}\n\n',
            'data: {"choices":[{"delta":{}}],"usage":{"prompt_tokens":5,"completion_tokens":1}}\n\n',
            "data: [DONE]\n\n",
          ),
        ),
      ),
    );
    const chunks = await collect(createOpenRouterProvider("key", "m").stream({ system: "s", user: "u", signal: AbortSignal.timeout(1_000) }));
    expect(chunks).toEqual([
      { type: "text", text: "Hi" },
      // OpenRouter reports which model in the fallback list answered.
      { type: "usage", usage: { inputTokens: 5, outputTokens: 1 }, model: "google/gemma-4-31b-it:free" },
    ]);
  });

  it("treats an error event mid-stream as a failure", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(streamOf('data: {"choices":[{"delta":{"content":"Hi"}}]}\n\n', 'data: {"error":{"message":"overloaded"}}\n\n'))));
    await expect(collect(createOpenRouterProvider("key", "m").stream({ system: "s", user: "u", signal: AbortSignal.timeout(1_000) }))).rejects.toBeInstanceOf(ProviderError);
  });
});

function fakeStreamer(name: LlmProvider["name"], script: (string | Error)[]): LlmProvider {
  return {
    name,
    async generate() {
      throw new Error("not used");
    },
    async *stream(): AsyncGenerator<LlmStreamChunk> {
      for (const step of script) {
        if (step instanceof Error) throw step;
        yield { type: "text", text: step };
      }
    },
  };
}

describe("streamWithFallback", () => {
  const run = (providers: LlmProvider[]) => {
    const texts: string[] = [];
    let resets = 0;
    const attempts: AttemptLog[] = [];
    const result = streamWithFallback({ system: "s", user: "u", providers, budgetMs: 10_000, attempts, onText: (text) => texts.push(text), onReset: () => (resets += 1) });
    return { result, texts, attempts, resets: () => resets };
  };

  it("streams from the first provider", async () => {
    const { result, texts } = run([fakeStreamer("gemini", ["A", "B"])]);
    expect(await result).toEqual({ text: "AB", provider: "gemini" });
    expect(texts).toEqual(["A", "B"]);
  });

  it("falls back before the first token without a reset", async () => {
    const { result, resets, attempts } = run([fakeStreamer("gemini", [new ProviderError("bad", false, 400)]), fakeStreamer("openrouter", ["ok"])]);
    expect(await result).toEqual({ text: "ok", provider: "openrouter" });
    expect(resets()).toBe(0);
    expect(attempts.map((attempt) => [attempt.provider, attempt.ok])).toEqual([
      ["gemini", false],
      ["openrouter", true],
    ]);
  });

  it("resets partial output when a stream breaks mid-answer", async () => {
    const { result, resets, texts } = run([fakeStreamer("gemini", ["Half an ans", new ProviderError("cut", true)]), fakeStreamer("openrouter", ["Full answer"])]);
    expect(await result).toEqual({ text: "Full answer", provider: "openrouter" });
    expect(resets()).toBe(1);
    expect(texts).toEqual(["Half an ans", "Full answer"]);
  });

  it("returns null when every provider fails", async () => {
    const { result } = run([fakeStreamer("gemini", [new ProviderError("bad", false, 400)])]);
    expect(await result).toBeNull();
  });
});
