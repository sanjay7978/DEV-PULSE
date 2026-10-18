import { parseEvent, readSse } from "./sse";
import { type LlmProvider, ProviderError, providerFetch, readJson } from "./types";

interface GeminiPayload {
  candidates?: Array<{ content?: { parts?: Array<{ text?: string }> }; finishReason?: string }>;
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
}

export function createGeminiProvider(apiKey: string, model: string): LlmProvider {
  return {
    name: "gemini",
    async generate({ system, user, signal, responseSchema }) {
      const response = await providerFetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: "POST",
          // Key in a header, not the query string, so it never lands in URL logs.
          headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: system }] },
            contents: [{ role: "user", parts: [{ text: user }] }],
            generationConfig: {
              temperature: 0.2,
              responseMimeType: "application/json",
              ...(responseSchema ? { responseSchema } : {}),
              // Summarizing pre-computed facts doesn't benefit from "thinking"; disabling
              // it on Flash models cuts latency from ~10 s to a few seconds.
              ...(/flash/i.test(model) ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
            },
          }),
          signal,
        },
        "Gemini",
      );

      const payload = await readJson<GeminiPayload>(response, "Gemini");
      const text = payload.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("");
      if (!text) throw new ProviderError("Gemini returned an empty response", false);

      return {
        text,
        model,
        usage: {
          inputTokens: payload.usageMetadata?.promptTokenCount,
          outputTokens: payload.usageMetadata?.candidatesTokenCount,
        },
      };
    },

    async *stream({ system, user, signal }) {
      const response = await providerFetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: system }] },
            contents: [{ role: "user", parts: [{ text: user }] }],
            generationConfig: { temperature: 0.2, ...(/flash/i.test(model) ? { thinkingConfig: { thinkingBudget: 0 } } : {}) },
          }),
          signal,
        },
        "Gemini",
      );

      let produced = false;
      let usage: GeminiPayload["usageMetadata"];
      for await (const data of readSse(response.body, "Gemini")) {
        const payload = parseEvent<GeminiPayload>(data, "Gemini");
        const text = payload.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("") ?? "";
        if (text) {
          produced = true;
          yield { type: "text", text };
        }
        if (payload.usageMetadata) usage = payload.usageMetadata;
      }
      if (!produced) throw new ProviderError("Gemini returned an empty stream", false);
      yield { type: "usage", usage: { inputTokens: usage?.promptTokenCount, outputTokens: usage?.candidatesTokenCount }, model };
    },
  };
}
