import { parseEvent, readSse } from "./sse";
import { type LlmProvider, ProviderError, providerFetch, readJson } from "./types";

interface OpenRouterStreamEvent {
  choices?: Array<{ delta?: { content?: string | null } }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
  error?: { message?: string };
}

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

    async *stream({ system, user, signal }) {
      const response = await providerFetch(
        "https://openrouter.ai/api/v1/chat/completions",
        {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}`, "X-Title": "DevPulse AI" },
          body: JSON.stringify({
            model,
            temperature: 0.2,
            stream: true,
            usage: { include: true },
            messages: [
              { role: "system", content: system },
              { role: "user", content: user },
            ],
          }),
          signal,
        },
        "OpenRouter",
      );

      let produced = false;
      let usage: OpenRouterStreamEvent["usage"];
      for await (const data of readSse(response.body, "OpenRouter")) {
        if (data.trim() === "[DONE]") break;
        const event = parseEvent<OpenRouterStreamEvent>(data, "OpenRouter");
        // Errors after the stream has started arrive as an event, not an HTTP status.
        if (event.error) throw new ProviderError("OpenRouter stream returned an error", true);
        const text = event.choices?.[0]?.delta?.content ?? "";
        if (text) {
          produced = true;
          yield { type: "text", text };
        }
        if (event.usage) usage = event.usage;
      }
      if (!produced) throw new ProviderError("OpenRouter returned an empty stream", false);
      yield { type: "usage", usage: { inputTokens: usage?.prompt_tokens, outputTokens: usage?.completion_tokens } };
    },
  };
}
