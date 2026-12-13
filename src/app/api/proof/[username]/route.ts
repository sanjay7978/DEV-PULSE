import { z } from "zod";
import { getStoredReport } from "@/lib/analysis-cache";
import { errorResponse, jsonError } from "@/lib/api";
import { withRequestLogging } from "@/lib/logger";
import { allowedClaim, claimKey, parseClaim } from "@/lib/proof";
import { githubUsernameSchema } from "@/lib/schemas";
import { proofResponse, resolveProof } from "@/services/proof";
import { decodeParam } from "@/lib/route-param";

export const runtime = "nodejs";

const querySchema = z.object({
  repo: z.string().trim().min(1).max(100).regex(/^[\w.-]+$/, "Invalid repository name"),
  claim: z.string().trim().min(1).max(80),
});

/**
 * "Show me the code": the lines that prove one claim about one repo.
 * Public, like report pages. Only claims the stored report makes can be
 * read, so this never fetches arbitrary files from GitHub.
 */
export const GET = withRequestLogging<{ params: Promise<{ username: string }> }>("proof", async (request, log, { params }) => {
  try {
    const username = githubUsernameSchema.parse(decodeParam((await params).username));
    const url = new URL(request.url);
    const query = querySchema.parse({ repo: url.searchParams.get("repo"), claim: url.searchParams.get("claim") });
    const claim = parseClaim(query.claim);
    if (!claim) return jsonError("VALIDATION_ERROR", "Unknown claim", 400);

    const report = await getStoredReport(username);
    if (!report) return jsonError("REPORT_NOT_FOUND", `No report for @${username} yet`, 404);
    if (!report.projects.some((project) => project.name === query.repo)) return jsonError("PROOF_NOT_FOUND", `${query.repo} isn't part of this report`, 404);
    if (!allowedClaim(report, query.repo, claim)) return jsonError("VALIDATION_ERROR", "This report doesn't make that claim about this repository", 400);

    const { proof, cached } = await resolveProof(report, query.repo, claim, log);
    log.info("proof", { claim: claimKey(claim), cached, found: proof.found, snippets: proof.snippets.length });
    return Response.json(proofResponse(report, query.repo, claim, proof), {
      headers: { "Cache-Control": "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400" },
    });
  } catch (error) {
    return errorResponse(error, log);
  }
});
