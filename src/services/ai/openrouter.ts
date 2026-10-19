import { parseEvent, readSse } from "./sse";
import { type LlmProvider, ProviderError, providerFetch, readJson } from "./types";

interface OpenRouterStreamEvent {
  model?: string;
  choices?: Array<{ delta?: { content?: string | null } }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
  error?: { message?: string };
}

interface OpenRouterPayload {
  choices?: Array<{ message?: { content?: string | null } }>;
  model?: string;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

/** OpenRouter accepts at most this many models in a fallback list. */
const MAX_MODELS = 3;

/** "a, b ,c" → ["a", "b", "c"], deduplicated, at most MAX_MODELS. */
export function parseModelList(value: string | string[]): string[] {
  const items = (Array.isArray(value) ? value : value.split(",")).map((item) => item.trim()).filter(Boolean);
  return [...new Set(items)].slice(0, MAX_MODELS);
}

/**
 * OpenRouter's OpenAI-compatible chat API, the fallback provider. With
 * several models, OpenRouter's native `models` routing tries them in order
 * server-side (e.g. when a free model is down or rate-limited), so a
 * fallback costs no extra round trip.
 */
export function createOpenRouterProvider(apiKey: string, models: string | string[]): LlmProvider {
  const list = parseModelList(models);
  if (list.length === 0) throw new Error("OPENROUTER_MODEL must name at least one model");
  const model = list[0];
  const routing = list.length > 1 ? { models: list } : { model };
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
            ...routing,
            temperature: 0.2,
            // No JSON mode, and no reasoning: the free models in the default list reason for 25-115 s
            // before answering in JSON mode, and with reasoning off JSON mode garbles the keys. With
            // both off they return valid JSON in about 10-20 s; every caller's parser already
            // extracts the object from fenced or chatty output and validates it with zod.
            reasoning: { enabled: false },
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
            ...routing,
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
      let answeredBy: string | undefined;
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
        if (event.model) answeredBy = event.model;
      }
      if (!produced) throw new ProviderError("OpenRouter returned an empty stream", false);
      yield { type: "usage", usage: { inputTokens: usage?.prompt_tokens, outputTokens: usage?.completion_tokens }, model: answeredBy };
    },
  };
}
