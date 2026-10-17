import { apiErrorSchema, type ChatMessage, type ChatResult, CHAT_STAGES, profileChatEventSchema } from "@/lib/schemas";

export type ChatStage = (typeof CHAT_STAGES)[number];

export interface ChatHandlers {
  onStage: (stage: ChatStage) => void;
  onDelta: (text: string) => void;
  onReset: () => void;
}

/** Sends a question to /api/profile-chat and reads the NDJSON stream until a result or error. */
export async function askProfile(request: { username: string; question: string; history: ChatMessage[] }, handlers: ChatHandlers): Promise<ChatResult> {
  let response: Response;
  try {
    response = await fetch("/api/profile-chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(request) });
  } catch {
    throw new Error("Network error. Please try again.");
  }
  if (!response.ok || !response.body) {
    const error = apiErrorSchema.safeParse(await response.json().catch(() => null));
    throw new Error(error.success ? error.data.error.message : "Couldn't answer that. Please try again.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    const lines = buffer.split("\n");
    buffer = done ? "" : (lines.pop() ?? "");
    for (const line of lines) {
      if (!line.trim()) continue;
      let json: unknown;
      try {
        json = JSON.parse(line);
      } catch {
        throw new Error("The server sent a malformed update.");
      }
      const event = profileChatEventSchema.safeParse(json);
      if (!event.success) throw new Error("The server returned an invalid answer.");
      switch (event.data.type) {
        case "stage":
          handlers.onStage(event.data.stage);
          break;
        case "delta":
          handlers.onDelta(event.data.text);
          break;
        case "reset":
          handlers.onReset();
          break;
        case "result":
          return event.data.result;
        case "error":
          throw new Error(event.data.error.message);
      }
    }
    if (done) throw new Error("The answer stream ended unexpectedly.");
  }
}
