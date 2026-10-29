import { getStoredReport } from "@/lib/analysis-cache";
import { errorResponse, jsonError } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { getRateLimitEnv } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { getInterviewQuestions } from "@/lib/interview-cache";
import { withRequestLogging } from "@/lib/logger";
import { consumeRateLimits } from "@/lib/rate-limit";
import { isSameOrigin } from "@/lib/request";
import { type MockFeedbackResponse, mockFeedbackRequestSchema, mockFeedbackResponseSchema } from "@/lib/schemas";
import { ruleBasedQuestions } from "@/services/ai/interview";
import { generateMockFeedback, prepareAnswers } from "@/services/ai/mock-feedback";

export const runtime = "nodejs";
export const maxDuration = 60;

const DAY_MS = 24 * 60 * 60 * 1_000;
const FEEDBACK_PER_USER_PER_DAY = 10;

/**
 * Feedback on a finished voice mock interview. The questions are re-derived
 * here from the report (the client only sends indexes), the answers are
 * checked and never stored or logged, and over the AI limits the feedback
 * comes from DevPulse's rules instead of failing.
 */
export const POST = withRequestLogging("mock-interview-feedback", async (request, log) => {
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
    const input = mockFeedbackRequestSchema.parse(body);

    const report = await getStoredReport(input.username);
    if (!report) throw new AppError("Analyze this profile first.", 404, "REPORT_NOT_FOUND");
    if (report.meta.analyzedAt !== input.analyzedAt) {
      throw new AppError("This report was re-analyzed during your interview. Start a new practice to get feedback.", 409, "REPORT_CHANGED");
    }
    const cached = await getInterviewQuestions(input.username, report.meta.analyzedAt);
    const questions = cached?.questions ?? ruleBasedQuestions(report);
    const prepared = prepareAnswers(report, questions, input.answers);
    if (prepared.length === 0) throw new AppError("Those questions don't belong to this report.", 400, "VALIDATION_ERROR");

    const [perUser, global] = await Promise.all([
      consumeRateLimits([{ key: `mock-feedback:user:${user.userId}`, limit: FEEDBACK_PER_USER_PER_DAY, windowMs: DAY_MS }]),
      consumeRateLimits([{ key: "ai:global:day", limit: getRateLimitEnv().AI_DAILY_CALL_LIMIT, windowMs: DAY_MS }]),
    ]);
    const outcome = await generateMockFeedback(prepared, { aiAllowed: perUser.allowed && global.allowed });

    // Counts only: answers are never logged.
    log.info("mock_interview_feedback", {
      username: input.username,
      userId: user.userId,
      answers: prepared.length,
      answered: prepared.filter((answer) => answer.transcript.length > 0).length,
      source: outcome.source,
      dropped: outcome.dropped,
      limited: !perUser.allowed || !global.allowed,
      attempts: outcome.attempts,
    });
    const response: MockFeedbackResponse = mockFeedbackResponseSchema.parse({ source: outcome.source, answers: outcome.answers });
    return Response.json(response, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error, log);
  }
});
