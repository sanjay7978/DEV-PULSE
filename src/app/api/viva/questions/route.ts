import { getStoredReport } from "@/lib/analysis-cache";
import { errorResponse, jsonError } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { withRequestLogging } from "@/lib/logger";
import { isSameOrigin } from "@/lib/request";
import { vivaRequestSchema } from "@/lib/schemas";
import { resolveViva } from "@/services/viva";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * The AI Viva's questions: snippets of the candidate's own code with a
 * question for each. Needs a stored report (never starts an analysis); a
 * cached set is returned as is, otherwise the code is read from GitHub
 * within the per-user and global limits. Templates stand in for AI when its
 * budget is spent. No code or question text is logged.
 */
export const POST = withRequestLogging("viva-questions", async (request, log) => {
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
    const input = vivaRequestSchema.parse(body);

    const report = await getStoredReport(input.username);
    if (!report) throw new AppError("Analyze this profile first.", 404, "REPORT_NOT_FOUND");

    const { response, cached } = await resolveViva(report, log, { userId: user.userId, codeMode: input.codeMode });
    log.info("viva_questions", { username: input.username, userId: user.userId, cached, questions: response.questions.length, source: response.source });
    return Response.json(response, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error, log);
  }
});
