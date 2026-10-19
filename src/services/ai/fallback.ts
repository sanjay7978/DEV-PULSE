import { getAiEnv } from "@/lib/env";
import { createGeminiProvider } from "./gemini";
import { createOpenRouterProvider } from "./openrouter";
import { type LlmProvider, type LlmUsage, ProviderError } from "./types";

/**
 * Shared provider chain for every LLM feature: providers are tried in order
 * (Gemini → OpenRouter). Each gets one retry, only for transient failures
 * (429, 5xx, timeout), with jittered backoff; output that fails `parse`
 * moves straight to the next provider. Returns null when every provider
 * failed or the time budget ran out, and the caller falls back to rules.
 */

export interface AttemptLog {
  provider: LlmProvider["name"];
  /** The model that answered, when the provider reports it (OpenRouter may fail over between models). */
  model?: string;
  ok: boolean;
  latencyMs: number;
  error?: string;
  inputTokens?: number;
  outputTokens?: number;
}

export interface FallbackResult<T> {
  value: T;
  provider: LlmProvider["name"];
}

const MAX_ATTEMPT_MS = 20_000;
const MIN_ATTEMPT_MS = 3_000;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Providers whose quota is used up, until when. Module state, so it lives
 * per server instance: enough to stop every request from spending two doomed
 * calls (and a second of latency) on an exhausted daily quota.
 */
const cooldowns = new Map<LlmProvider["name"], number>();

export function isCoolingDown(provider: LlmProvider["name"], now = Date.now()): boolean {
  const until = cooldowns.get(provider);
  if (until === undefined) return false;
  if (until <= now) {
    cooldowns.delete(provider);
    return false;
  }
  return true;
}

function noteFailure(provider: LlmProvider["name"], error: unknown, now = Date.now()) {
  if (error instanceof ProviderError && error.cooldownMs) cooldowns.set(provider, now + error.cooldownMs);
}

/** Snapshot for logs and `npm run ai:status`: provider → ISO time it becomes available again. */
export function providerCooldowns(now = Date.now()): Record<string, string> {
  return Object.fromEntries([...cooldowns.entries()].filter(([, until]) => until > now).map(([name, until]) => [name, new Date(until).toISOString()]));
}

/** Test hook. */
export function resetProviderCooldowns(): void {
  cooldowns.clear();
}

export function configuredProviders(): LlmProvider[] {
  const env = getAiEnv();
  const providers: LlmProvider[] = [];
  if (env.GEMINI_API_KEY) providers.push(createGeminiProvider(env.GEMINI_API_KEY, env.GEMINI_MODEL));
  if (env.OPENROUTER_API_KEY) providers.push(createOpenRouterProvider(env.OPENROUTER_API_KEY, env.OPENROUTER_MODEL));
  return providers;
}

export async function runWithFallback<T>(options: {
  system: string;
  user: string;
  responseSchema?: object;
  parse: (text: string) => T;
  providers: LlmProvider[];
  budgetMs: number;
  attempts: AttemptLog[];
}): Promise<FallbackResult<T> | null> {
  const deadline = Date.now() + options.budgetMs;

  const available = options.providers.filter((provider) => {
    if (!isCoolingDown(provider.name)) return true;
    options.attempts.push({ provider: provider.name, ok: false, latencyMs: 0, error: "skipped: quota exhausted" });
    return false;
  });

  for (const [index, provider] of available.entries()) {
    // The per-attempt cap only exists to leave time for the next provider; the last one may use the whole budget.
    const last = index === available.length - 1;
    for (let attempt = 0; attempt < 2; attempt++) {
      const remaining = deadline - Date.now();
      if (remaining < MIN_ATTEMPT_MS) return null;

      const started = Date.now();
      try {
        const response = await provider.generate({
          system: options.system,
          user: options.user,
          responseSchema: options.responseSchema,
          signal: AbortSignal.timeout(last ? remaining : Math.min(MAX_ATTEMPT_MS, remaining)),
        });
        const value = options.parse(response.text);
        options.attempts.push({
          provider: provider.name,
          model: response.model,
          ok: true,
          latencyMs: Date.now() - started,
          inputTokens: response.usage.inputTokens,
          outputTokens: response.usage.outputTokens,
        });
        return { value, provider: provider.name };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        options.attempts.push({ provider: provider.name, ok: false, latencyMs: Date.now() - started, error: message });
        noteFailure(provider.name, error);

        const retryable = error instanceof ProviderError && error.retryable;
        if (!retryable || attempt === 1) break;
        await sleep(400 + Math.random() * 800);
      }
    }
  }
  return null;
}

export interface StreamResult {
  text: string;
  provider: LlmProvider["name"];
}

/**
 * Streaming counterpart of runWithFallback for free-text answers. Each
 * provider is tried in order (one retry for transient failures that happen
 * before any text arrives). If a provider fails after it has started
 * streaming, `onReset` tells the caller to discard the partial text, and the
 * next provider starts over. Returns null when every provider failed or the
 * budget ran out.
 */
export async function streamWithFallback(options: {
  system: string;
  user: string;
  providers: LlmProvider[];
  budgetMs: number;
  attempts: AttemptLog[];
  onText: (text: string) => void;
  onReset: () => void;
}): Promise<StreamResult | null> {
  const deadline = Date.now() + options.budgetMs;

  for (const provider of options.providers) {
    if (isCoolingDown(provider.name)) {
      options.attempts.push({ provider: provider.name, ok: false, latencyMs: 0, error: "skipped: quota exhausted" });
      continue;
    }
    for (let attempt = 0; attempt < 2; attempt++) {
      const remaining = deadline - Date.now();
      if (remaining < MIN_ATTEMPT_MS) return null;

      const started = Date.now();
      let text = "";
      let usage: LlmUsage = {};
      let answeredBy: string | undefined;
      try {
        for await (const chunk of provider.stream({ system: options.system, user: options.user, signal: AbortSignal.timeout(remaining) })) {
          if (chunk.type === "text") {
            text += chunk.text;
            options.onText(chunk.text);
          } else {
            usage = chunk.usage;
            answeredBy = chunk.model;
          }
        }
        options.attempts.push({ provider: provider.name, model: answeredBy, ok: true, latencyMs: Date.now() - started, inputTokens: usage.inputTokens, outputTokens: usage.outputTokens });
        return { text, provider: provider.name };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        options.attempts.push({ provider: provider.name, ok: false, latencyMs: Date.now() - started, error: message });
        noteFailure(provider.name, error);
        if (text) {
          // Partial output from a failed stream must not be shown as an answer.
          options.onReset();
          break;
        }
        const retryable = error instanceof ProviderError && error.retryable;
        if (!retryable || attempt === 1) break;
        await sleep(400 + Math.random() * 800);
      }
    }
  }
  return null;
}
