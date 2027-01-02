import { cookies } from "next/headers";
import { after } from "next/server";
import { getCachedAnalysis, storeAnalysis } from "@/lib/analysis-cache";
import { ANON_COOKIE_NAME, anonymousCookieHeader, anonymousId, anonymousLimitKeys, ipLimitKey } from "@/lib/anonymous";
import { errorResponse, jsonError, toApiError } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { recordHistory } from "@/lib/history";
import { withRequestLogging } from "@/lib/logger";
import { isOptedOut, reportRemovedError } from "@/lib/opt-out";
import { recordSnapshot } from "@/lib/score-history";
import { getRateLimitEnv } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { consumeRateLimits, rateLimitHeaders } from "@/lib/rate-limit";
import { getClientIp, isSameOrigin } from "@/lib/request";
import { type AnalysisEvent, type AnalysisResult, analysisResultSchema, analyzeRequestSchema } from "@/lib/schemas";
import { runAnalysis } from "@/services/analysis";
import { startMilestones } from "@/services/milestones";

export const runtime = "nodejs";

const REFRESH_MIN_AGE_MS = 5 * 60 * 1_000;
// GitHub (~2–15 s) plus a 25 s AI budget. Vercel Hobby allows up to 60 s.
export const maxDuration = 60;
/** Year in code's dates are read after the report is sent, if this much of the function's time is left. */
const FUNCTION_MS = 56_000;
const MIN_MILESTONE_MS = 10_000;

const HOUR_MS = 60 * 60 * 1_000;
const DAY_MS = 24 * HOUR_MS;

export const POST = withRequestLogging("analyze", async (request, log) => {
  const startedAt = Date.now();
  try {
    if (!isSameOrigin(request)) return jsonError("FORBIDDEN", "Cross-origin request rejected", 403);

    // Signed-out visitors may analyze too: a few fresh analyses a day (see below).
    const user = await getSessionUser();

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new AppError("Request body must be valid JSON", 400, "INVALID_JSON");
    }
    const { username, insights, refresh: refreshRequested } = analyzeRequestSchema.parse(body);
    // Re-checking GitHub is for signed-in users; a visitor always gets the stored report when there is one.
    const refresh = refreshRequested && user !== null;
    const userId = user?.userId ?? null;
    if (await isOptedOut(username)) throw reportRemovedError(username);

    // Cache hits cost no GitHub or LLM quota, so they don't count against the limit.
    // A refresh skips the cache, unless the report is only minutes old (nothing will have changed) and complete.
    const cached = await getCachedAnalysis(username);
    const fresh = cached !== null && !cached.partial && Date.now() - new Date(cached.meta.analyzedAt).getTime() < REFRESH_MIN_AGE_MS;
    if (cached && (!refresh || fresh)) {
      log.info("analysis", { username, userId, anonymous: !user, cached: true, score: cached.score });
      if (user) await recordHistory(user.userId, cached).catch((error) => log.error("history_record_failed", { username, error }));
      return Response.json(cached);
    }

    const limits = getRateLimitEnv();
    const ip = getClientIp(request);
    // Visitors are counted per day under a random cookie id and a salted IP hash (never the raw IP).
    const visitor = user ? null : anonymousId((await cookies()).get(ANON_COOKIE_NAME)?.value);
    const visitorKeys = visitor ? anonymousLimitKeys(ip, visitor.id, limits.ANON_HASH_SALT) : null;
    const visitorCookie: Record<string, string> =
      visitor?.fresh ? { "Set-Cookie": anonymousCookieHeader(visitor.id, process.env.NODE_ENV === "production") } : {};
    const limit = await consumeRateLimits([
      user
        ? { key: `analyze:user:${user.userId}`, limit: limits.RATE_LIMIT_USER_PER_HOUR, windowMs: HOUR_MS }
        : { key: visitorKeys!.id, limit: limits.ANON_ANALYSES_PER_DAY, windowMs: DAY_MS },
      ...(visitorKeys ? [{ key: visitorKeys.ip, limit: limits.ANON_ANALYSES_PER_DAY, windowMs: DAY_MS }] : []),
      { key: ipLimitKey("analyze:ip", ip, limits.ANON_HASH_SALT), limit: limits.RATE_LIMIT_IP_PER_HOUR, windowMs: HOUR_MS },
    ]);
    if (!limit.allowed) {
      const headers = { ...rateLimitHeaders(limit), ...visitorCookie };
      if (!user && limit.rule.key.startsWith("analyze:anon:")) {
        log.info("anonymous_limit_reached", { username });
        return jsonError("ANON_LIMIT", "You've used today's free analysis. Sign in to analyze more profiles.", 429, {
          headers,
          retryAfterSeconds: Number(headers["Retry-After"]),
        });
      }
      return jsonError("RATE_LIMITED", "You've reached the analysis limit. Please try again later.", 429, {
        headers,
        retryAfterSeconds: Number(headers["Retry-After"]),
      });
    }

    // A global daily cap keeps LLM usage inside free-tier quotas. Over the cap,
    // the analysis still completes with rule-based insights instead of failing.
    // Rules-only requests (shortlists) don't touch the AI budget at all.
    const aiBudget =
      insights === "ai"
        ? await consumeRateLimits([{ key: "ai:global:day", limit: limits.AI_DAILY_CALL_LIMIT, windowMs: DAY_MS }])
        : { allowed: false };

    // Stream progress as NDJSON so the UI can show real stages. Errors after this
    // point arrive as an "error" event, since the 200 status is already sent.
    const encoder = new TextEncoder();
    let finished: AnalysisResult | null = null;
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (event: AnalysisEvent) => controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        try {
          const run = await runAnalysis(username, {
            aiAllowed: aiBudget.allowed,
            onStage: (stage) => send({ type: "stage", stage }),
          });
          const result = analysisResultSchema.parse(run.result);
          // The owner may have removed the profile while this ran.
          if (await isOptedOut(username)) throw reportRemovedError(username);

          const attempts = run.outcome.attempts;
          log.info("analysis", {
            username,
            userId,
            anonymous: !user,
            cached: false,
            score: result.score,
            scoringVersion: result.meta.scoringVersion,
            timings: run.timings,
            github: run.github,
            partial: result.partial?.missing ?? null,
            insightsSource: run.outcome.source,
            // The provider that produced the insights, and whether an earlier one failed first.
            provider: attempts.find((attempt) => attempt.ok)?.provider ?? null,
            fallbackUsed: run.outcome.source === "rules" || attempts.some((attempt) => !attempt.ok),
            inputTokens: sum(attempts.map((attempt) => attempt.inputTokens)),
            outputTokens: sum(attempts.map((attempt) => attempt.outputTokens)),
            attempts,
            grounding: run.outcome.grounding,
            insightsRequested: insights,
            aiBudgetExhausted: insights === "ai" && !aiBudget.allowed,
          });

          await Promise.all([
            storeAnalysis(result).catch((error) => log.error("cache_store_failed", { username, error })),
            user ? recordHistory(user.userId, result).catch((error) => log.error("history_record_failed", { username, error })) : null,
            // A partial score in the timeline would read as the developer getting worse.
            result.partial ? null : recordSnapshot(result).catch((error) => log.error("snapshot_record_failed", { username, error })),
          ]);
          send({ type: "result", result });
          finished = result;
        } catch (error) {
          const { status, error: body } = toApiError(error, log);
          log.warn("analysis_failed", { username, userId, anonymous: !user, status, code: body.code });
          send({ type: "error", error: body });
        } finally {
          controller.close();
        }
      },
    });

    // Shortlists (rules-only) analyze many profiles at once and nobody opens their stories, so they skip this.
    if (insights === "ai") {
      after(async () => {
        const left = FUNCTION_MS - (Date.now() - startedAt);
        if (finished && left >= MIN_MILESTONE_MS) await (await startMilestones(finished, log, left)).work;
      });
    }

    return new Response(stream, {
      headers: {
        ...rateLimitHeaders(limit),
        ...visitorCookie,
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (error) {
    return errorResponse(error, log);
  }
});

function sum(values: (number | undefined)[]): number | undefined {
  const known = values.filter((value): value is number => value !== undefined);
  return known.length ? known.reduce((total, value) => total + value, 0) : undefined;
}
