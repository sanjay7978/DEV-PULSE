import { errorResponse, jsonError } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { getRateLimitEnv } from "@/lib/env";
import { withRequestLogging } from "@/lib/logger";
import { consumeRateLimits } from "@/lib/rate-limit";
import { isSameOrigin } from "@/lib/request";
import { candidateProjects } from "@/lib/resume-lines";
import { getCachedLines, resumeLinesKey, storeLines } from "@/lib/resume-lines-cache";
import { type ResumeLinesResult, resumeLinesResultSchema } from "@/lib/schemas";
import { RESUME_LINES_VERSION, templateLines, writeResumeLines } from "@/services/ai/resume-lines";
import { prepareResume } from "@/services/resume/prepare";

export const runtime = "nodejs";
// Claims come from the cache after a check; then one LLM call for the lines.
export const maxDuration = 60;

const HOUR_MS = 60 * 60 * 1_000;
const DAY_MS = 24 * HOUR_MS;
const LINES_PER_USER_PER_HOUR = 10;

/**
 * Suggested resume lines for a resume's projects, built from the GitHub
 * report's verified facts. Takes the same form as /api/resume-check. Over
 * the AI limits it still answers, with template lines.
 */
export const POST = withRequestLogging("resume-lines", async (request, log) => {
  try {
    if (!isSameOrigin(request)) return jsonError("FORBIDDEN", "Cross-origin request rejected", 403);
    const user = await getSessionUser();
    if (!user) return jsonError("UNAUTHORIZED", "Please sign in", 401);

    const prepared = await prepareResume(request, { userId: user.userId, log });
    if (prepared.status === "missing-report") {
      return jsonError("REPORT_NOT_FOUND", `Analyze @${prepared.username} first`, 404, { details: { username: prepared.username } });
    }
    const { report, check } = prepared;
    const candidates = candidateProjects(check, report);
    const respond = (value: Omit<ResumeLinesResult, "username" | "analyzedAt">) =>
      Response.json(resumeLinesResultSchema.parse({ username: report.profile.username, analyzedAt: report.meta.analyzedAt, ...value }));

    const key = resumeLinesKey(report.profile.username, report.meta.analyzedAt, candidates);
    const cached = candidates.length > 0 ? await getCachedLines(key, RESUME_LINES_VERSION) : null;
    if (cached) {
      log.info("resume_lines", { userId: user.userId, cached: true, lines: cached.lines.length, source: cached.source });
      return respond(cached);
    }

    let aiAllowed = candidates.length > 0;
    if (aiAllowed) {
      const limit = await consumeRateLimits([{ key: `resume-lines:user:${user.userId}`, limit: LINES_PER_USER_PER_HOUR, windowMs: HOUR_MS }]);
      const budget = limit.allowed ? await consumeRateLimits([{ key: "ai:global:day", limit: getRateLimitEnv().AI_DAILY_CALL_LIMIT, windowMs: DAY_MS }]) : limit;
      aiAllowed = limit.allowed && budget.allowed;
    }
    const outcome = aiAllowed ? await writeResumeLines(candidates) : { lines: templateLines(candidates), source: "rules" as const, rejected: {}, replaced: 0, attempts: [] };

    // Counts only: never the resume or the lines.
    log.info("resume_lines", {
      userId: user.userId,
      cached: false,
      lines: outcome.lines.length,
      aiLines: outcome.lines.filter((line) => line.source === "ai").length,
      replaced: outcome.replaced,
      rejected: outcome.rejected,
      source: outcome.source,
      attempts: outcome.attempts,
    });
    const value = { lines: outcome.lines, source: outcome.source, replaced: outcome.replaced };
    // Template lines are free and instant, so only AI results are cached.
    if (outcome.source !== "rules") await storeLines(key, RESUME_LINES_VERSION, value).catch((error) => log.error("resume_lines_store_failed", { error }));
    return respond(value);
  } catch (error) {
    return errorResponse(error, log);
  }
});
