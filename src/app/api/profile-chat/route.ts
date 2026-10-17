import { getStoredReport } from "@/lib/analysis-cache";
import { errorResponse, jsonError, toApiError } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { getRateLimitEnv } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { withRequestLogging } from "@/lib/logger";
import { consumeRateLimits, rateLimitHeaders } from "@/lib/rate-limit";
import { isSameOrigin } from "@/lib/request";
import { chatResultSchema, type ProfileChatEvent, profileChatRequestSchema } from "@/lib/schemas";
import { configuredEmbedder } from "@/services/ai/embeddings";
import { answerProfileQuestion } from "@/services/ai/profile-chat";
import { ensureProfileIndex, retrieve } from "@/services/rag/index";

export const runtime = "nodejs";
export const maxDuration = 60;

const HOUR_MS = 60 * 60 * 1_000;
const DAY_MS = 24 * HOUR_MS;
const QUESTIONS_PER_USER_PER_HOUR = 60;

/**
 * "Ask this profile": retrieval-augmented answers about an analyzed profile,
 * streamed as NDJSON (stage → delta… → result). The index is built on the
 * first question and reused until the report changes.
 */
export const POST = withRequestLogging("profile-chat", async (request, log) => {
  try {
    if (!isSameOrigin(request)) return jsonError("FORBIDDEN", "Cross-origin request rejected", 403);
    const user = await getSessionUser();
    if (!user) return jsonError("UNAUTHORIZED", "Please sign in", 401);

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new AppError("Request body must be valid JSON", 400, "INVALID_JSON");
    }
    const { username, question, history } = profileChatRequestSchema.parse(body);

    const report = await getStoredReport(username);
    if (!report) throw new AppError("Analyze this profile first, then ask about it.", 404, "REPORT_NOT_FOUND");

    const limit = await consumeRateLimits([{ key: `chat:user:${user.userId}`, limit: QUESTIONS_PER_USER_PER_HOUR, windowMs: HOUR_MS }]);
    if (!limit.allowed) {
      const headers = rateLimitHeaders(limit);
      return jsonError("RATE_LIMITED", "You've reached the question limit. Please try again later.", 429, {
        headers,
        retryAfterSeconds: Number(headers["Retry-After"]),
      });
    }
    // One unit of the shared daily AI budget per question (covers embeddings and the answer).
    const aiBudget = await consumeRateLimits([{ key: "ai:global:day", limit: getRateLimitEnv().AI_DAILY_CALL_LIMIT, windowMs: DAY_MS }]);
    const embedder = aiBudget.allowed ? configuredEmbedder() : null;

    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (event: ProfileChatEvent) => controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        const started = Date.now();
        try {
          send({ type: "stage", stage: "indexing" });
          const index = await ensureProfileIndex(report, { embedder });

          send({ type: "stage", stage: "retrieving" });
          const retrieval = await retrieve(username, question, { embedder, embedded: index.embedded });

          send({ type: "stage", stage: "answering" });
          const outcome = await answerProfileQuestion({
            report,
            question,
            history,
            chunks: retrieval.chunks,
            aiAllowed: aiBudget.allowed,
            onText: (text) => send({ type: "delta", text }),
            onReset: () => send({ type: "reset" }),
          });
          const result = chatResultSchema.parse(outcome.result);

          const attempts = outcome.attempts;
          log.info("profile_chat", {
            username,
            userId: user.userId,
            index,
            retrieval: { usedVectors: retrieval.usedVectors, candidates: retrieval.candidates, chunks: retrieval.chunks.length, readmeChunks: retrieval.chunks.filter((chunk) => chunk.kind === "readme").length },
            source: result.source,
            provider: attempts.find((attempt) => attempt.ok)?.provider ?? null,
            inputTokens: attempts.reduce((sum, attempt) => sum + (attempt.inputTokens ?? 0), 0) || undefined,
            outputTokens: attempts.reduce((sum, attempt) => sum + (attempt.outputTokens ?? 0), 0) || undefined,
            citations: result.citations.length,
            invalidCitations: outcome.check?.invalidCitations,
            unsupported: result.unsupported,
            ungroundedTechnologies: outcome.check?.ungroundedTechnologies,
            attempts,
            latencyMs: Date.now() - started,
          });
          send({ type: "result", result });
        } catch (error) {
          const { status, error: apiError } = toApiError(error, log);
          log.warn("profile_chat_failed", { username, userId: user.userId, status, code: apiError.code });
          send({ type: "error", error: apiError });
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: { ...rateLimitHeaders(limit), "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" },
    });
  } catch (error) {
    return errorResponse(error, log);
  }
});
