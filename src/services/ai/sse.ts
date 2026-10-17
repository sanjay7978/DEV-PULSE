import { ProviderError } from "./types";

/**
 * Minimal server-sent events reader: yields the payload of each `data:` field
 * (multi-line data joined with "\n"). Enough for Gemini's `alt=sse` stream
 * and OpenAI-compatible chat streams; comments and other fields are ignored.
 */
export async function* readSse(body: ReadableStream<Uint8Array> | null, provider: string): AsyncGenerator<string> {
  if (!body) throw new ProviderError(`${provider} returned an empty stream`, true);
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let data: string[] = [];

  const flush = function* () {
    if (data.length > 0) yield data.join("\n");
    data = [];
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      let newline: number;
      while ((newline = buffer.search(/\r?\n/)) !== -1) {
        const line = buffer.slice(0, newline);
        buffer = buffer.slice(buffer[newline] === "\r" ? newline + 2 : newline + 1);
        if (line === "") yield* flush();
        else if (line.startsWith("data:")) data.push(line.slice(line.startsWith("data: ") ? 6 : 5));
      }
      if (done) {
        if (buffer.startsWith("data:")) data.push(buffer.slice(buffer.startsWith("data: ") ? 6 : 5));
        yield* flush();
        return;
      }
    }
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    const aborted = error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError");
    throw new ProviderError(`${provider} stream ${aborted ? "timed out" : "was interrupted"}`, true);
  } finally {
    reader.releaseLock();
  }
}

/** Parses one event payload; malformed JSON mid-stream means a broken stream. */
export function parseEvent<T>(payload: string, provider: string): T {
  try {
    return JSON.parse(payload) as T;
  } catch {
    throw new ProviderError(`${provider} sent a malformed stream event`, true);
  }
}
