import { errorResponse, jsonError } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { getRateLimitEnv } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { withRequestLogging } from "@/lib/logger";
import { consumeRateLimits } from "@/lib/rate-limit";
import { isSameOrigin } from "@/lib/request";
import { type VivaFeedbackResponse, vivaFeedbackRequestSchema, vivaFeedbackResponseSchema } from "@/lib/schemas";
import { getPublishedVivaSet } from "@/lib/viva-cache";
import { configuredProviders, isCoolingDown } from "@/services/ai/fallback";
import { generateVivaFeedback, prepareVivaAnswers } from "@/services/ai/viva-feedback";

export const runtime = "nodejs";
export const maxDuration = 60;

const DAY_MS = 24 * 60 * 60 * 1_000;
const FEEDBACK_PER_USER_PER_DAY = 10;

/**
 * Feedback on a finished AI Viva. The questions and code are re-derived here
 * from the published set (the client sends its ID and question indexes), the answers are
 * checked and never stored or logged, and over the AI limits the feedback
 * comes from DevPulse's rules instead of failing.
 */
export const POST = withRequestLogging("viva-feedback", async (request, log) => {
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
    const input = vivaFeedbackRequestSchema.parse(body);

    const set = await getPublishedVivaSet(input.setId, input.username);
    if (!set || set.analyzedAt !== input.analyzedAt) {
      throw new AppError("These questions are no longer available. Start a new viva to get feedback.", 409, "REPORT_CHANGED");
    }
    const prepared = prepareVivaAnswers(set.questions, input.answers);
    if (prepared.length === 0) throw new AppError("Those questions don't belong to this viva.", 400, "VALIDATION_ERROR");

    const providers = configuredProviders();
    const answered = prepared.filter((answer) => answer.transcript.length > 0).length;
    const eligible = answered > 0 && providers.some((provider) => !isCoolingDown(provider.name));
    const aiAllowed = eligible &&
      (await consumeRateLimits([{ key: `viva-feedback:user:${user.userId}`, limit: FEEDBACK_PER_USER_PER_DAY, windowMs: DAY_MS }])).allowed &&
      (await consumeRateLimits([{ key: "ai:global:day", limit: getRateLimitEnv().AI_DAILY_CALL_LIMIT, windowMs: DAY_MS }])).allowed;
    const outcome = await generateVivaFeedback(prepared, { aiAllowed, providers });

    // Counts only: answers and code are never logged.
    log.info("viva_feedback", {
      username: input.username,
      userId: user.userId,
      answers: prepared.length,
      answered,
      source: outcome.source,
      dropped: outcome.dropped,
      limited: eligible && !aiAllowed,
      attempts: outcome.attempts,
    });
    const response: VivaFeedbackResponse = vivaFeedbackResponseSchema.parse({ source: outcome.source, answers: outcome.answers });
    return Response.json(response, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error, log);
  }
});
