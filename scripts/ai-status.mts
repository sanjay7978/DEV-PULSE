/**
 * "How much AI do I have left today?" Prints which providers are configured,
 * OpenRouter's free-model counter (from GET /api/v1/key, which costs nothing),
 * and, with --gemini, Gemini's state via one tiny request (that request counts
 * against Gemini's free daily quota, so it's opt-in). Never prints keys.
 *
 * Usage: npm run ai:status [-- --gemini]
 */
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });

const { getAiEnv } = await import("@/lib/env");
const { parseModelList } = await import("@/services/ai/openrouter");
const { quotaCooldownMs } = await import("@/services/ai/types");

const env = getAiEnv();
const formatWait = (ms: number) => (ms >= 3_600_000 ? `${(ms / 3_600_000).toFixed(1)} h` : `${Math.ceil(ms / 60_000)} min`);

console.log("AI providers (tried in this order)");
console.log(`  1. Gemini      ${env.GEMINI_API_KEY ? `configured · ${env.GEMINI_MODEL} · embeddings ${env.GEMINI_EMBEDDING_MODEL}` : "not configured (GEMINI_API_KEY)"}`);
console.log(`  2. OpenRouter  ${env.OPENROUTER_API_KEY ? `configured · ${parseModelList(env.OPENROUTER_MODEL).join(" → ")}` : "not configured (OPENROUTER_API_KEY)"}`);
console.log("  then: rule-based fallbacks (no AI)\n");

if (env.OPENROUTER_API_KEY) {
  try {
    const response = await fetch("https://openrouter.ai/api/v1/key", { headers: { Authorization: `Bearer ${env.OPENROUTER_API_KEY}` }, signal: AbortSignal.timeout(10_000) });
    if (!response.ok) {
      console.log(`OpenRouter: key check failed (HTTP ${response.status}). Is OPENROUTER_API_KEY correct?`);
    } else {
      const { data } = (await response.json()) as { data?: Record<string, unknown> };
      const pick = (key: string) => (data && key in data ? JSON.stringify(data[key]) : undefined);
      console.log("OpenRouter key");
      for (const key of ["is_free_tier", "free_model_daily_requests", "rate_limit", "usage", "limit", "limit_remaining"]) {
        const value = pick(key);
        if (value !== undefined) console.log(`  ${key.padEnd(26)} ${value}`);
      }
      console.log("");
    }
  } catch (error) {
    console.log(`OpenRouter: couldn't reach the API (${error instanceof Error ? error.message : error})\n`);
  }
}

if (env.GEMINI_API_KEY) {
  if (!process.argv.includes("--gemini")) {
    console.log("Gemini: free tier for this model is 20 requests/day (from Google's quota errors).");
    console.log("        Run with -- --gemini to check it now (uses 1 of those requests).");
  } else {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.GEMINI_MODEL)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
      body: JSON.stringify({ contents: [{ parts: [{ text: "Reply with OK." }] }], generationConfig: { maxOutputTokens: 5 } }),
      signal: AbortSignal.timeout(15_000),
    });
    if (response.ok) {
      console.log("Gemini: available ✓");
    } else {
      const body = await response.text();
      const cooldown = response.status === 429 ? quotaCooldownMs(body, response.headers) : undefined;
      const limit = /"quotaValue":\s*"(\d+)"/.exec(body)?.[1];
      console.log(
        cooldown
          ? `Gemini: daily quota used up${limit ? ` (limit ${limit}/day)` : ""}; resets in about ${formatWait(cooldown)}. OpenRouter answers until then.`
          : `Gemini: HTTP ${response.status}${response.status === 429 ? " (per-minute limit; try again shortly)" : ""}`,
      );
    }
  }
}
