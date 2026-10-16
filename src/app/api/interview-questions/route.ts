import { getStoredReport } from "@/lib/analysis-cache";
import { errorResponse, jsonError } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { getRateLimitEnv } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { getInterviewQuestions, storeInterviewQuestions } from "@/lib/interview-cache";
import { withRequestLogging } from "@/lib/logger";
import { consumeRateLimits, rateLimitHeaders } from "@/lib/rate-limit";
import { isSameOrigin } from "@/lib/request";
import { type InterviewQuestionSet, interviewQuestionSetSchema, interviewRequestSchema } from "@/lib/schemas";
import { generateInterviewQuestions } from "@/services/ai/interview";

export const runtime = "nodejs";
export const maxDuration = 60;

const HOUR_MS = 60 * 60 * 1_000;
const DAY_MS = 24 * HOUR_MS;
const QUESTIONS_PER_USER_PER_HOUR = 20;

/** Interview questions for an already-analyzed profile. Cached per report; regenerated when the report changes. */
export const POST = withRequestLogging("interview-questions", async (request, log) => {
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
    const { username } = interviewRequestSchema.parse(body);

    const report = await getStoredReport(username);
    if (!report) throw new AppError("Analyze this profile first, then generate interview questions.", 404, "REPORT_NOT_FOUND");

    const cached = await getInterviewQuestions(username, report.meta.analyzedAt);
    if (cached) {
      log.info("interview_questions", { username, userId: user.userId, cached: true });
      return Response.json(cached);
    }

    const limit = await consumeRateLimits([
      { key: `questions:user:${user.userId}`, limit: QUESTIONS_PER_USER_PER_HOUR, windowMs: HOUR_MS },
    ]);
    if (!limit.allowed) {
      const headers = rateLimitHeaders(limit);
      return jsonError("RATE_LIMITED", "You've reached the limit for interview questions. Please try again later.", 429, {
        headers,
        retryAfterSeconds: Number(headers["Retry-After"]),
      });
    }
    const aiBudget = await consumeRateLimits([
      { key: "ai:global:day", limit: getRateLimitEnv().AI_DAILY_CALL_LIMIT, windowMs: DAY_MS },
    ]);

    const outcome = await generateInterviewQuestions(report, { aiAllowed: aiBudget.allowed });
    log.info("interview_questions", {
      username,
      userId: user.userId,
      source: outcome.source,
      provider: outcome.attempts.find((attempt) => attempt.ok)?.provider ?? null,
      attempts: outcome.attempts,
      grounding: outcome.grounding,
    });

    const set: InterviewQuestionSet = interviewQuestionSetSchema.parse({
      questions: outcome.questions,
      source: outcome.source,
      generatedAt: new Date().toISOString(),
      analyzedAt: report.meta.analyzedAt,
    });
    // Don't pin rule-based questions: a later request may get AI ones.
    if (set.source !== "rules") {
      await storeInterviewQuestions(username, set).catch((error) => log.error("interview_store_failed", { username, error }));
    }
    return Response.json(set);
  } catch (error) {
    return errorResponse(error, log);
  }
});
