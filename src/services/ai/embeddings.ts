import { getAiEnv } from "@/lib/env";
import { ProviderError, providerFetch, readJson } from "./types";

/**
 * Gemini text embeddings for retrieval. 768 dimensions (Matryoshka-truncated
 * from the model's default), which is plenty for a corpus of <100 chunks and
 * keeps rows small. Returns null when no Gemini key is configured, and
 * callers fall back to full-text search.
 */

export const EMBEDDING_DIMENSIONS = 768;
const BATCH_SIZE = 100;

type TaskType = "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY";

interface BatchEmbedPayload {
  embeddings?: Array<{ values?: number[] }>;
}

export interface Embedder {
  model: string;
  embed(texts: string[], taskType: TaskType, signal?: AbortSignal): Promise<number[][]>;
}

export function createGeminiEmbedder(apiKey: string, model: string): Embedder {
  return {
    model,
    async embed(texts, taskType, signal) {
      const vectors: number[][] = [];
      for (let start = 0; start < texts.length; start += BATCH_SIZE) {
        const batch = texts.slice(start, start + BATCH_SIZE);
        const response = await providerFetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:batchEmbedContents`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
            body: JSON.stringify({
              requests: batch.map((text) => ({
                model: `models/${model}`,
                content: { parts: [{ text }] },
                taskType,
                outputDimensionality: EMBEDDING_DIMENSIONS,
              })),
            }),
            signal: signal ?? AbortSignal.timeout(15_000),
          },
          "Gemini embeddings",
        );
        const payload = await readJson<BatchEmbedPayload>(response, "Gemini embeddings");
        const values = payload.embeddings?.map((embedding) => embedding.values ?? []) ?? [];
        if (values.length !== batch.length || values.some((vector) => vector.length !== EMBEDDING_DIMENSIONS)) {
          throw new ProviderError("Gemini embeddings returned an unexpected shape", false);
        }
        vectors.push(...values.map(normalize));
      }
      return vectors;
    },
  };
}

/** Truncated embeddings aren't unit-length; normalize so cosine distance behaves. */
export function normalize(vector: number[]): number[] {
  const length = Math.hypot(...vector);
  return length > 0 ? vector.map((value) => value / length) : vector;
}

export function configuredEmbedder(): Embedder | null {
  const env = getAiEnv();
  return env.GEMINI_API_KEY ? createGeminiEmbedder(env.GEMINI_API_KEY, env.GEMINI_EMBEDDING_MODEL) : null;
}

/** pgvector's text input format. */
export function toVectorLiteral(vector: number[]): string {
  return `[${vector.map((value) => (Number.isFinite(value) ? value.toFixed(7) : "0")).join(",")}]`;
}
