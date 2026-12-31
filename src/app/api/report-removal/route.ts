import { ipLimitKey } from "@/lib/anonymous";
import { errorResponse, jsonError } from "@/lib/api";
import { getRateLimitEnv } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { withRequestLogging } from "@/lib/logger";
import { isOptedOut, removeProfile, restoreProfile } from "@/lib/opt-out";
import { hasOwnershipCode, ownershipCode } from "@/lib/ownership";
import { consumeRateLimits, rateLimitHeaders } from "@/lib/rate-limit";
import { getClientIp, isSameOrigin } from "@/lib/request";
import { type RemovalResponse, removalRequestSchema } from "@/lib/schemas";
import { ownerWrittenTexts } from "@/services/github/ownership";

export const runtime = "nodejs";

const CHECKS_PER_IP_PER_HOUR = 20;
const HOUR_MS = 60 * 60 * 1_000;

/**
 * Report removal for the owner of a GitHub account, no DevPulse account
 * needed. `step: "code"` returns the code to put on GitHub; `step: "verify"`
 * looks for it there and, only then, removes (or allows) the report.
 */
export const POST = withRequestLogging("report-removal", async (request, log) => {
  try {
    if (!isSameOrigin(request)) return jsonError("FORBIDDEN", "Cross-origin request rejected", 403);
    const body: unknown = await request.json().catch(() => {
      throw new AppError("Request body must be valid JSON", 400, "INVALID_JSON");
    });
    const { username, step } = removalRequestSchema.parse(body);
    const limits = getRateLimitEnv();
    const limit = await consumeRateLimits([{ key: ipLimitKey("report-removal:ip", getClientIp(request), limits.ANON_HASH_SALT), limit: CHECKS_PER_IP_PER_HOUR, windowMs: HOUR_MS }]);
    if (!limit.allowed) {
      const headers = rateLimitHeaders(limit);
      return jsonError("RATE_LIMITED", "Too many checks. Please try again later.", 429, { headers, retryAfterSeconds: Number(headers["Retry-After"]) });
    }

    const removed = await isOptedOut(username);
    const action = removed ? "restore" : "remove";
    const respond = (response: RemovalResponse) => Response.json(response, { headers: { "Cache-Control": "no-store" } });
    if (step === "code") return respond({ removed, code: ownershipCode(username, action, limits.ANON_HASH_SALT) });

    if (!hasOwnershipCode(await ownerWrittenTexts(username), username, action, limits.ANON_HASH_SALT)) {
      return jsonError("OWNERSHIP_NOT_PROVEN", `The code isn't in @${username}'s bio or newest public gists yet. GitHub can take a minute to show a change.`, 403);
    }
    if (action === "remove") await removeProfile(username);
    else await restoreProfile(username);
    log.info("report_removal", { username, action });
    return respond({ removed: action === "remove", code: null });
  } catch (error) {
    return errorResponse(error, log);
  }
});
