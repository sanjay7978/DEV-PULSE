import { getAiEnv } from "@/lib/env";
import { createGeminiProvider } from "./gemini";
import { createOpenRouterProvider } from "./openrouter";
import { type LlmProvider, ProviderError } from "./types";

/**
 * Shared provider chain for every LLM feature: providers are tried in order
 * (Gemini → OpenRouter). Each gets one retry, only for transient failures
 * (429, 5xx, timeout), with jittered backoff; output that fails `parse`
 * moves straight to the next provider. Returns null when every provider
 * failed or the time budget ran out, and the caller falls back to rules.
 */

export interface AttemptLog {
  provider: LlmProvider["name"];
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

  for (const provider of options.providers) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const remaining = deadline - Date.now();
      if (remaining < MIN_ATTEMPT_MS) return null;

      const started = Date.now();
      try {
        const response = await provider.generate({
          system: options.system,
          user: options.user,
          responseSchema: options.responseSchema,
          signal: AbortSignal.timeout(Math.min(MAX_ATTEMPT_MS, remaining)),
        });
        const value = options.parse(response.text);
        options.attempts.push({
          provider: provider.name,
          ok: true,
          latencyMs: Date.now() - started,
          inputTokens: response.usage.inputTokens,
          outputTokens: response.usage.outputTokens,
        });
        return { value, provider: provider.name };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        options.attempts.push({ provider: provider.name, ok: false, latencyMs: Date.now() - started, error: message });

        const retryable = error instanceof ProviderError && error.retryable;
        if (!retryable || attempt === 1) break;
        await sleep(400 + Math.random() * 800);
      }
    }
  }
  return null;
}
