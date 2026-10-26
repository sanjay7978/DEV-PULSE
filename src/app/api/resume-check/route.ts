import { errorResponse, jsonError } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { withRequestLogging } from "@/lib/logger";
import { isSameOrigin } from "@/lib/request";
import { prepareResume } from "@/services/resume/prepare";

export const runtime = "nodejs";
// One LLM extraction (with fallback) at most.
export const maxDuration = 60;

/**
 * Checks a resume (PDF upload or pasted text) against the stored GitHub
 * report for a username. The resume is read in memory, never stored or
 * logged; contact details are redacted before any LLM sees it.
 */
export const POST = withRequestLogging("resume-check", async (request, log) => {
  try {
    if (!isSameOrigin(request)) return jsonError("FORBIDDEN", "Cross-origin request rejected", 403);
    const user = await getSessionUser();
    if (!user) return jsonError("UNAUTHORIZED", "Please sign in", 401);

    const prepared = await prepareResume(request, { userId: user.userId, log });
    if (prepared.status === "missing-report") {
      // The client analyzes the profile (it streams progress) and then retries.
      return jsonError("REPORT_NOT_FOUND", `Analyze @${prepared.username} first`, 404, { details: { username: prepared.username } });
    }
    const { check: result } = prepared;

    // Counts only: never resume text, names, or claims.
    log.info("resume_checked", {
      userId: user.userId,
      username: result.username,
      input: prepared.input,
      chars: prepared.chars,
      cached: prepared.claimsCached,
      ignoredInstructions: result.extraction.ignoredInstructions,
      source: result.extraction.source,
      ...result.summary,
      projects: result.projects.length,
      matchedProjects: result.projects.filter((project) => project.match).length,
    });
    return Response.json(result);
  } catch (error) {
    return errorResponse(error, log);
  }
});
