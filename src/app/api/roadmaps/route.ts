import { getStoredReport } from "@/lib/analysis-cache";
import { errorResponse, jsonError } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { withRequestLogging } from "@/lib/logger";
import { consumeRateLimits, rateLimitHeaders } from "@/lib/rate-limit";
import { isSameOrigin } from "@/lib/request";
import { createRoadmap } from "@/lib/roadmap-store";
import { createRoadmapRequestSchema } from "@/lib/schemas";
import { buildRoadmap, markTargets } from "@/lib/skill-roadmap";
import { roadmapSummaries } from "@/services/roadmaps";

export const runtime = "nodejs";

const HOUR_MS = 60 * 60 * 1_000;
const CREATES_PER_USER_PER_HOUR = 30;

/** The signed-in user's saved roadmaps, with progress. */
export const GET = withRequestLogging("roadmaps", async (_request, log) => {
  try {
    const user = await getSessionUser();
    if (!user) return jsonError("UNAUTHORIZED", "Please sign in", 401);
    return Response.json({ roadmaps: await roadmapSummaries(user.userId) });
  } catch (error) {
    return errorResponse(error, log);
  }
});

/**
 * Saves a roadmap from a job match the client already has. Only requirement
 * names and flags are sent and stored (never the job description or resume);
 * which ones to plan for is decided here, from the stored report.
 */
export const POST = withRequestLogging("roadmaps", async (request, log) => {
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
    const input = createRoadmapRequestSchema.parse(body);

    const limit = await consumeRateLimits([{ key: `roadmap:user:${user.userId}`, limit: CREATES_PER_USER_PER_HOUR, windowMs: HOUR_MS }]);
    if (!limit.allowed) {
      throw new AppError("You've made a lot of roadmaps. Please try again later.", 429, "RATE_LIMITED", Number(rateLimitHeaders(limit)["Retry-After"]));
    }

    const report = await getStoredReport(input.username);
    if (!report) throw new AppError("Analyze this profile first, then make a roadmap.", 404, "REPORT_NOT_FOUND");

    const requirements = markTargets(input.requirements, report);
    const roadmap = buildRoadmap(requirements, report);
    if (roadmap.milestones.length === 0) {
      throw new AppError("Nothing to plan: everything GitHub can check for this job is already in the code.", 400, "VALIDATION_ERROR");
    }

    const id = await createRoadmap(user.userId, { username: report.profile.username, title: input.title, source: input.source, requirements });
    log.info("roadmap_created", { userId: user.userId, username: report.profile.username, source: input.source, requirements: requirements.length, milestones: roadmap.milestones.length });
    return Response.json({ id }, { status: 201 });
  } catch (error) {
    return errorResponse(error, log);
  }
});
