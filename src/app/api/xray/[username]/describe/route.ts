import { getStoredReport } from "@/lib/analysis-cache";
import { errorResponse, jsonError } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { getRateLimitEnv } from "@/lib/env";
import { withRequestLogging } from "@/lib/logger";
import { consumeRateLimits } from "@/lib/rate-limit";
import { isSameOrigin } from "@/lib/request";
import { githubUsernameSchema, xrayDescribeRequestSchema, xrayDescribeResponseSchema } from "@/lib/schemas";
import { XRAY_VERSION } from "@/lib/xray";
import { storeDescriptions } from "@/lib/xray-cache";
import { describeXray } from "@/services/ai/xray-describe";
import { resolveXray } from "@/services/xray";
import { decodeParam } from "@/lib/route-param";

export const runtime = "nodejs";
export const maxDuration = 60;

const HOUR_MS = 60 * 60 * 1_000;
const DAY_MS = 24 * HOUR_MS;
const DESCRIBES_PER_USER_PER_HOUR = 20;

/** "Explain the boxes": checked AI one-liners for an X-ray. Signed in only; cached on the X-ray, so each costs one AI call. */
export const POST = withRequestLogging<{ params: Promise<{ username: string }> }>("xray-describe", async (request, log, { params }) => {
  try {
    if (!isSameOrigin(request)) return jsonError("FORBIDDEN", "Cross-origin request rejected", 403);
    const user = await getSessionUser();
    if (!user) return jsonError("UNAUTHORIZED", "Please sign in", 401);

    const username = githubUsernameSchema.parse(decodeParam((await params).username));
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return jsonError("INVALID_JSON", "Request body must be JSON", 400);
    }
    const input = xrayDescribeRequestSchema.parse(body);
    const report = await getStoredReport(username);
    if (!report) return jsonError("REPORT_NOT_FOUND", `No report for @${username} yet`, 404);

    const { xray } = await resolveXray(report, input.repo, log);
    if (xray.descriptions) return Response.json(xrayDescribeResponseSchema.parse({ descriptions: xray.descriptions, status: "ok" }));

    const limit = await consumeRateLimits([{ key: `xray-describe:user:${user.userId}`, limit: DESCRIBES_PER_USER_PER_HOUR, windowMs: HOUR_MS }]);
    const budget = limit.allowed ? await consumeRateLimits([{ key: "ai:global:day", limit: getRateLimitEnv().AI_DAILY_CALL_LIMIT, windowMs: DAY_MS }]) : limit;
    if (!limit.allowed || !budget.allowed) return jsonError("RATE_LIMITED", "AI descriptions are paused for now. Please try again later.", 429);

    const outcome = await describeXray(input.repo, xray.xray, Object.keys(report.languageShare));
    log.info("xray_describe", { userId: user.userId, ok: Boolean(outcome.descriptions), rejected: outcome.rejected, attempts: outcome.attempts });
    if (outcome.descriptions) {
      await storeDescriptions(username, input.repo, XRAY_VERSION, outcome.descriptions).catch((error) => log.error("xray_describe_store_failed", { error }));
    }
    return Response.json(xrayDescribeResponseSchema.parse({ descriptions: outcome.descriptions, status: outcome.descriptions ? "ok" : "unavailable" }));
  } catch (error) {
    return errorResponse(error, log);
  }
});
