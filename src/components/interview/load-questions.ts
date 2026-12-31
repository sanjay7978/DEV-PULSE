import { apiErrorSchema, type VivaCodeMode, type VivaQuestionsResponse, vivaQuestionsResponseSchema } from "@/lib/schemas";

export async function readError(response: Response, fallback: string): Promise<string> {
  const data: unknown = await response.json().catch(() => null);
  const parsed = apiErrorSchema.safeParse(data);
  return parsed.success ? parsed.data.error.message : fallback;
}

/** The profile's question set, shared by the session and the list (the server caches it, so both show the same questions). */
export async function loadQuestions(username: string, codeMode: VivaCodeMode, signal?: AbortSignal): Promise<{ ok: true; set: VivaQuestionsResponse } | { ok: false; message: string }> {
  try {
    const response = await fetch("/api/viva/questions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, codeMode }),
      signal,
    });
    if (!response.ok) return { ok: false, message: await readError(response, "Couldn't load the questions. Please try again.") };
    const set = vivaQuestionsResponseSchema.safeParse(await response.json());
    if (!set.success) return { ok: false, message: "Couldn't load the questions. Please try again." };
    if (set.data.questions.length === 0) return { ok: false, message: set.data.reason ?? "There was nothing in these repositories to ask about yet." };
    return { ok: true, set: set.data };
  } catch {
    return { ok: false, message: "Network error. Please try again." };
  }
}
