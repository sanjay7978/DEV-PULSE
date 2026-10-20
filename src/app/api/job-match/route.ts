import { getStoredReport } from "@/lib/analysis-cache";
import { errorResponse, jsonError } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { matchJob } from "@/lib/job-match";
import { withRequestLogging } from "@/lib/logger";
import { isSameOrigin } from "@/lib/request";
import { type JobMatchResult, jobMatchRequestSchema, jobMatchResultSchema } from "@/lib/schemas";
import { resolveJobRequirements } from "@/services/ai/resolve-job-requirements";

export const runtime = "nodejs";
export const maxDuration = 60;


/**
 * Matches an already-analyzed profile against a job description. The LLM only
 * extracts requirements from the JD (cached by hash, so one JD costs one call
 * however many candidates it's matched against); the match is deterministic.
 */
export const POST = withRequestLogging("job-match", async (request, log) => {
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
    const { username, jobDescription } = jobMatchRequestSchema.parse(body);

    const report = await getStoredReport(username);
    if (!report) throw new AppError("Analyze this profile first, then match it against a job.", 404, "REPORT_NOT_FOUND");

    const extracted = await resolveJobRequirements(jobDescription, { userId: user.userId, log });
    const cached = extracted.cached;

    const match = matchJob(extracted.requirements, report);
    const result: JobMatchResult = jobMatchResultSchema.parse({
      username: report.profile.username,
      ...match,
      source: extracted.source,
      droppedRequirements: extracted.dropped,
      analyzedAt: report.meta.analyzedAt,
    });

    log.info("job_match", {
      username,
      userId: user.userId,
      cached,
      source: result.source,
      requirements: result.requirements.length,
      fitScore: result.fitScore,
      required: result.required,
    });
    return Response.json(result);
  } catch (error) {
    return errorResponse(error, log);
  }
});
