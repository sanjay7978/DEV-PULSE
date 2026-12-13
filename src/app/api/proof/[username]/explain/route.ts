import { getStoredReport } from "@/lib/analysis-cache";
import { errorResponse, jsonError } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { getRateLimitEnv } from "@/lib/env";
import { withRequestLogging } from "@/lib/logger";
import { allowedClaim, allowedTechnologies, claimKey, claimLabel, PROOF_VERSION, parseClaim } from "@/lib/proof";
import { storeExplanation } from "@/lib/proof-cache";
import { consumeRateLimits } from "@/lib/rate-limit";
import { isSameOrigin } from "@/lib/request";
import { githubUsernameSchema, proofExplainRequestSchema, proofExplainResponseSchema } from "@/lib/schemas";
import { explainProof } from "@/services/ai/proof-explain";
import { resolveProof } from "@/services/proof";
import { decodeParam } from "@/lib/route-param";

export const runtime = "nodejs";
export const maxDuration = 60;

const HOUR_MS = 60 * 60 * 1_000;
const DAY_MS = 24 * HOUR_MS;
const EXPLANATIONS_PER_USER_PER_HOUR = 20;

/**
 * "Explain this code": one checked AI sentence about a proof's snippet.
 * Signed in only; cached on the proof, so each proof costs one AI call.
 */
export const POST = withRequestLogging<{ params: Promise<{ username: string }> }>("proof-explain", async (request, log, { params }) => {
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
    const input = proofExplainRequestSchema.parse(body);
    const claim = parseClaim(input.claim);
    if (!claim) return jsonError("VALIDATION_ERROR", "Unknown claim", 400);

    const report = await getStoredReport(username);
    if (!report) return jsonError("REPORT_NOT_FOUND", `No report for @${username} yet`, 404);
    if (!allowedClaim(report, input.repo, claim)) return jsonError("VALIDATION_ERROR", "This report doesn't make that claim about this repository", 400);

    const { proof } = await resolveProof(report, input.repo, claim, log);
    if (proof.explanation || !proof.found) return Response.json(proofExplainResponseSchema.parse({ explanation: proof.explanation, status: proof.explanation ? "ok" : "unavailable" }));

    const limit = await consumeRateLimits([{ key: `proof-explain:user:${user.userId}`, limit: EXPLANATIONS_PER_USER_PER_HOUR, windowMs: HOUR_MS }]);
    const budget = limit.allowed ? await consumeRateLimits([{ key: "ai:global:day", limit: getRateLimitEnv().AI_DAILY_CALL_LIMIT, windowMs: DAY_MS }]) : limit;
    if (!limit.allowed || !budget.allowed) return jsonError("RATE_LIMITED", "AI explanations are paused for now. Please try again later.", 429);

    const outcome = await explainProof({ repo: input.repo, label: claimLabel(claim), allowed: allowedTechnologies(report, input.repo), snippets: proof.snippets });
    log.info("proof_explain", { userId: user.userId, claim: claimKey(claim), ok: Boolean(outcome.explanation), rejected: outcome.rejected, attempts: outcome.attempts });
    if (outcome.explanation) {
      await storeExplanation(username, input.repo, claimKey(claim), PROOF_VERSION, outcome.explanation).catch((error) => log.error("proof_explain_store_failed", { error }));
    }
    return Response.json(proofExplainResponseSchema.parse({ explanation: outcome.explanation, status: outcome.explanation ? "ok" : outcome.rejected ? "rejected" : "unavailable" }));
  } catch (error) {
    return errorResponse(error, log);
  }
});
