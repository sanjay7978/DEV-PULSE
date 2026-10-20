import { errorResponse, jsonError } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { withRequestLogging } from "@/lib/logger";
import { isSameOrigin } from "@/lib/request";
import { type JobRequirementsResult, jobRequirementsRequestSchema, jobRequirementsResultSchema } from "@/lib/schemas";
import { resolveJobRequirements } from "@/services/ai/resolve-job-requirements";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Requirements extracted from a job description, for shortlists: the browser
 * matches each candidate with the pure matchJob, so a whole shortlist costs at
 * most one extraction (zero when the JD is cached).
 */
export const POST = withRequestLogging("job-requirements", async (request, log) => {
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
    const { jobDescription } = jobRequirementsRequestSchema.parse(body);
    const extracted = await resolveJobRequirements(jobDescription, { userId: user.userId, log });
    log.info("job_requirements", { userId: user.userId, cached: extracted.cached, source: extracted.source, requirements: extracted.requirements.length });

    const result: JobRequirementsResult = jobRequirementsResultSchema.parse({
      requirements: extracted.requirements,
      source: extracted.source,
      droppedRequirements: extracted.dropped,
    });
    return Response.json(result);
  } catch (error) {
    return errorResponse(error, log);
  }
});
