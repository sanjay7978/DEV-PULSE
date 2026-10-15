import { type LlmProvider, ProviderError, providerFetch, readJson } from "./types";

interface OpenRouterPayload {
  choices?: Array<{ message?: { content?: string | null } }>;
  model?: string;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

/** OpenRouter's OpenAI-compatible chat API. Used as the fallback provider. */
export function createOpenRouterProvider(apiKey: string, model: string): LlmProvider {
  return {
    name: "openrouter",
    async generate({ system, user, signal }) {
      const response = await providerFetch(
        "https://openrouter.ai/api/v1/chat/completions",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
            "X-Title": "DevPulse AI",
          },
          body: JSON.stringify({
            model,
            temperature: 0.2,
            response_format: { type: "json_object" },
            messages: [
              { role: "system", content: system },
              { role: "user", content: user },
            ],
          }),
          signal,
        },
        "OpenRouter",
      );

      const payload = await readJson<OpenRouterPayload>(response, "OpenRouter");
      const text = payload.choices?.[0]?.message?.content;
      if (!text) throw new ProviderError("OpenRouter returned an empty response", false);

      return {
        text,
        model: payload.model ?? model,
        usage: { inputTokens: payload.usage?.prompt_tokens, outputTokens: payload.usage?.completion_tokens },
      };
    },
  };
}
