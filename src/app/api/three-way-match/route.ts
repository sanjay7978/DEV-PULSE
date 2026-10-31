import { errorResponse, jsonError } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { withRequestLogging } from "@/lib/logger";
import { isSameOrigin } from "@/lib/request";
import { jobMatchRequestSchema, threeWayMatchResultSchema } from "@/lib/schemas";
import { threeWayMatch } from "@/lib/three-way-match";
import { resolveJobRequirements } from "@/services/ai/resolve-job-requirements";
import { prepareResume, readResumeForm } from "@/services/resume/prepare";

export const runtime = "nodejs";
// Two cached LLM extractions (job requirements and resume claims), run side by side.
export const maxDuration = 60;

/**
 * Matches a job description against both a resume and the stored GitHub
 * report. Multipart: `file` (PDF) or `text`, `username`, `jobDescription`.
 * The LLMs only extract (requirements from the JD, claims from the resume);
 * the match is deterministic. Neither text is stored or logged.
 */
export const POST = withRequestLogging("three-way-match", async (request, log) => {
  try {
    if (!isSameOrigin(request)) return jsonError("FORBIDDEN", "Cross-origin request rejected", 403);
    const user = await getSessionUser();
    if (!user) return jsonError("UNAUTHORIZED", "Please sign in", 401);

    const form = await readResumeForm(request);
    const jobDescription = jobMatchRequestSchema.shape.jobDescription.parse(typeof form.get("jobDescription") === "string" ? form.get("jobDescription") : "");

    const context = { userId: user.userId, log };
    const [prepared, job] = await Promise.all([prepareResume(form, context), resolveJobRequirements(jobDescription, context)]);
    if (prepared.status === "missing-report") {
      return jsonError("REPORT_NOT_FOUND", `Analyze @${prepared.username} first`, 404, { details: { username: prepared.username } });
    }

    const result = threeWayMatchResultSchema.parse(
      threeWayMatch({
        requirements: job.requirements,
        claims: prepared.claims,
        resumeText: prepared.text,
        check: prepared.check,
        report: prepared.report,
        jobSource: job.source,
        droppedRequirements: job.dropped,
      }),
    );

    // Counts only: never the resume, the job description, or what either says.
    log.info("three_way_matched", {
      userId: user.userId,
      username: result.username,
      input: prepared.input,
      jobCached: job.cached,
      resumeCached: prepared.claimsCached,
      jobSource: result.jobSource,
      resumeSource: result.resumeSource,
      ...result.counts,
      ...result.scores,
    });
    return Response.json(result);
  } catch (error) {
    return errorResponse(error, log);
  }
});
