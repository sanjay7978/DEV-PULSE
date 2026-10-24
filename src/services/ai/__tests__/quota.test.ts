import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_OPENROUTER_MODELS } from "@/lib/env";
import { type AttemptLog, isCoolingDown, providerCooldowns, resetProviderCooldowns, runWithFallback, streamWithFallback } from "@/services/ai/fallback";
import { createOpenRouterProvider, parseModelList } from "@/services/ai/openrouter";
import { type LlmProvider, type LlmStreamChunk, ProviderError, providerFetch, quotaCooldownMs } from "@/services/ai/types";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  resetProviderCooldowns();
});

// The body Gemini returns once the free daily quota is used (trimmed).
const GEMINI_DAILY_429 = JSON.stringify({
  error: {
    code: 429,
    message: "You exceeded your current quota… limit: 20, model: gemini-2.5-flash",
    status: "RESOURCE_EXHAUSTED",
    details: [
      { "@type": "type.googleapis.com/google.rpc.QuotaFailure", violations: [{ quotaId: "GenerateRequestsPerDayPerProjectPerModel-FreeTier", quotaValue: "20" }] },
      { "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: "24620s" },
    ],
  },
});

describe("quotaCooldownMs", () => {
  it("treats Gemini's daily quota as a cooldown until its retry delay", () => {
    expect(quotaCooldownMs(GEMINI_DAILY_429, new Headers())).toBe(24_620_000);
  });

  it("treats a short per-minute limit as retryable", () => {
    const body = JSON.stringify({ error: { details: [{ retryDelay: "12s", violations: [{ quotaId: "GenerateRequestsPerMinutePerProjectPerModel-FreeTier" }] }] } });
    expect(quotaCooldownMs(body, new Headers())).toBeUndefined();
    expect(quotaCooldownMs("not json", new Headers())).toBeUndefined();
  });

  it("understands OpenRouter's per-day message and reset header", () => {
    const now = 1_000_000;
    const body = JSON.stringify({ error: { message: "Rate limit exceeded: free-models-per-day" } });
    expect(quotaCooldownMs(body, new Headers({ "x-ratelimit-reset": String(now + 3_600_000) }), now)).toBe(3_600_000);
    // A daily limit with no reset time still cools down (for an hour).
    expect(quotaCooldownMs(body, new Headers(), now)).toBe(3_600_000);
  });
});

describe("providerFetch", () => {
  it("turns an exhausted quota into a non-retryable error with a cooldown", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(GEMINI_DAILY_429, { status: 429 })));
    const error = await providerFetch("https://example.test", {}, "Gemini").catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ProviderError);
    expect(error).toMatchObject({ retryable: false, status: 429, cooldownMs: 24_620_000 });
    // The provider's error body must not leak into the message.
    expect((error as Error).message).not.toContain("limit: 20");
  });

  it("cools OpenRouter down when every upstream provider failed (404 Provider returned error)", async () => {
    const body = JSON.stringify({ error: { message: "Provider returned error", code: 404, metadata: { raw: "Function 'x': Not found for account" } } });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status: 404 })));
    const error = await providerFetch("https://example.test", {}, "OpenRouter").catch((caught: unknown) => caught);
    expect(error).toMatchObject({ retryable: false, status: 404, cooldownMs: 5 * 60 * 1_000 });
    expect((error as Error).message).not.toContain("Not found for account");
  });

  it("leaves a 404 for an unknown model without a cooldown", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: { message: "No endpoints found for x:free", code: 404 } }), { status: 404 })));
    await expect(providerFetch("https://example.test", {}, "OpenRouter")).rejects.toMatchObject({ retryable: false, status: 404, cooldownMs: undefined });
  });

  it("keeps a plain 429 retryable", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 429 })));
    await expect(providerFetch("https://example.test", {}, "Gemini")).rejects.toMatchObject({ retryable: true, cooldownMs: undefined });
  });
});

/** A response whose headers arrive at once but whose body never finishes, like OpenRouter while the model is still working. */
function stalledBody(signal: AbortSignal) {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode("\n"));
      signal.addEventListener("abort", () => controller.error(signal.reason));
    },
  });
  return new Response(body, { status: 200, headers: { "Content-Type": "application/json" } });
}

describe("readJson", () => {
  it("reports an abort while reading the body as a retryable timeout, not a malformed body", async () => {
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => stalledBody(init.signal!)));
    const error = await createOpenRouterProvider("key", "a:free")
      .generate({ system: "s", user: "u", signal: AbortSignal.timeout(20) })
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ProviderError);
    expect(error).toMatchObject({ message: "OpenRouter timed out", retryable: true });
  });

  it("still reports a truncated body as malformed", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response('{"choices": [', { status: 200 })));
    await expect(createOpenRouterProvider("key", "a:free").generate({ system: "s", user: "u", signal: AbortSignal.timeout(1_000) })).rejects.toMatchObject({
      message: "OpenRouter returned a malformed response body",
      retryable: true,
    });
  });
});

function fakeProvider(name: LlmProvider["name"], behaviour: () => string | Error) {
  const provider = {
    name,
    calls: 0,
    async generate() {
      provider.calls += 1;
      const value = behaviour();
      if (value instanceof Error) throw value;
      return { text: value, model: "fake", usage: {} };
    },
    async *stream(): AsyncGenerator<LlmStreamChunk> {
      provider.calls += 1;
      const value = behaviour();
      if (value instanceof Error) throw value;
      yield { type: "text", text: value };
    },
  };
  return provider;
}

const exhausted = () => new ProviderError("Gemini quota exhausted (HTTP 429)", false, 429, 60 * 60 * 1_000);

describe("provider cooldowns", () => {
  it("skips an exhausted provider on later requests without calling it", async () => {
    const gemini = fakeProvider("gemini", exhausted);
    const openrouter = fakeProvider("openrouter", () => "answer");
    const run = (attempts: AttemptLog[]) =>
      runWithFallback({ system: "s", user: "u", parse: (text) => text, providers: [gemini, openrouter], budgetMs: 10_000, attempts });

    const first: AttemptLog[] = [];
    expect(await run(first)).toEqual({ value: "answer", provider: "openrouter" });
    expect(gemini.calls).toBe(1); // non-retryable: no second doomed call
    expect(isCoolingDown("gemini")).toBe(true);
    expect(Object.keys(providerCooldowns())).toEqual(["gemini"]);

    const second: AttemptLog[] = [];
    expect(await run(second)).toEqual({ value: "answer", provider: "openrouter" });
    expect(gemini.calls).toBe(1);
    expect(second[0]).toMatchObject({ provider: "gemini", ok: false, error: "skipped: quota exhausted" });
  });

  it("applies to streaming answers too", async () => {
    const gemini = fakeProvider("gemini", exhausted);
    const openrouter = fakeProvider("openrouter", () => "streamed");
    const options = (attempts: AttemptLog[]) => ({ system: "s", user: "u", providers: [gemini, openrouter], budgetMs: 10_000, attempts, onText: () => undefined, onReset: () => undefined });
    await streamWithFallback(options([]));
    const attempts: AttemptLog[] = [];
    expect(await streamWithFallback(options(attempts))).toEqual({ text: "streamed", provider: "openrouter" });
    expect(gemini.calls).toBe(1);
  });

  it("expires when the quota resets", () => {
    vi.useFakeTimers();
    const gemini = fakeProvider("gemini", exhausted);
    return runWithFallback({ system: "s", user: "u", parse: (text) => text, providers: [gemini], budgetMs: 10_000, attempts: [] }).then(() => {
      expect(isCoolingDown("gemini")).toBe(true);
      vi.advanceTimersByTime(60 * 60 * 1_000 + 1);
      expect(isCoolingDown("gemini")).toBe(false);
    });
  });
});

describe("per-attempt budget", () => {
  const timeouts = () => {
    const spy = vi.spyOn(AbortSignal, "timeout");
    return () => {
      const values = spy.mock.calls.map(([ms]) => ms);
      spy.mockRestore();
      return values;
    };
  };

  it("caps an attempt that has a provider after it, so the next one still gets time", async () => {
    const read = timeouts();
    const gemini = fakeProvider("gemini", () => new ProviderError("bad", false));
    const openrouter = fakeProvider("openrouter", () => "answer");
    await runWithFallback({ system: "s", user: "u", parse: (text) => text, providers: [gemini, openrouter], budgetMs: 30_000, attempts: [] });
    const [first, second] = read();
    expect(first).toBe(20_000);
    expect(second).toBeGreaterThan(29_000);
  });

  it("gives the last available provider the whole remaining budget when the first is in cooldown", async () => {
    const gemini = fakeProvider("gemini", exhausted);
    const openrouter = fakeProvider("openrouter", () => "answer");
    await runWithFallback({ system: "s", user: "u", parse: (text) => text, providers: [gemini, openrouter], budgetMs: 30_000, attempts: [] });

    const read = timeouts();
    const attempts: AttemptLog[] = [];
    expect(await runWithFallback({ system: "s", user: "u", parse: (text) => text, providers: [gemini, openrouter], budgetMs: 30_000, attempts })).toMatchObject({ provider: "openrouter" });
    const [only] = read();
    expect(only).toBeGreaterThan(29_000);
    expect(attempts.map((attempt) => attempt.provider)).toEqual(["gemini", "openrouter"]);
  });
});

describe("OpenRouter model list", () => {
  it("parses, trims, deduplicates, and caps at three", () => {
    expect(parseModelList(" a:free , b:free,a:free,,c,d ")).toEqual(["a:free", "b:free", "c"]);
    // Only explicit free chat models: a router can pick a non-chat model.
    expect(parseModelList(DEFAULT_OPENROUTER_MODELS).every((model) => model.endsWith(":free"))).toBe(true);
  });

  it("lists three models from different upstream providers", () => {
    const models = parseModelList(DEFAULT_OPENROUTER_MODELS);
    expect(models).toHaveLength(3);
    expect(new Set(models.map((model) => model.split("/")[0])).size).toBe(3);
  });

  it("sends OpenRouter's models array for a list and a single model otherwise", async () => {
    const bodies: Record<string, unknown>[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        bodies.push(JSON.parse(String(init.body)) as Record<string, unknown>);
        return Response.json({ choices: [{ message: { content: "{}" } }], model: "google/gemma-4-31b-it:free" });
      }),
    );
    const listed = await createOpenRouterProvider("key", "a:free,b:free").generate({ system: "s", user: "u", signal: AbortSignal.timeout(1_000) });
    await createOpenRouterProvider("key", "a:free").generate({ system: "s", user: "u", signal: AbortSignal.timeout(1_000) });
    expect(bodies[0]).toMatchObject({ models: ["a:free", "b:free"], reasoning: { enabled: false } });
    // JSON mode makes the free models slow or garbled; the callers parse the JSON themselves.
    expect(bodies[0]).not.toHaveProperty("response_format");
    expect(bodies[0]).not.toHaveProperty("model");
    expect(bodies[1]).toMatchObject({ model: "a:free" });
    expect(bodies[1]).not.toHaveProperty("models");
    // The model that actually answered is reported.
    expect(listed.model).toBe("google/gemma-4-31b-it:free");
  });
});
