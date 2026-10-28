import { AppError } from "@/lib/errors";
import type { Logger } from "@/lib/logger";
import { claimKey, claimLabel, locateProof, PROOF_VERSION, type ProofClaim, snippetUrl } from "@/lib/proof";
import { type CachedProof, getCachedProof, storeProof } from "@/lib/proof-cache";
import { consumeRateLimits } from "@/lib/rate-limit";
import { type AnalysisResult, type ProofResponse, proofResponseSchema } from "@/lib/schemas";
import { fetchProofFiles } from "@/services/github/proof-files";

/**
 * Resolves one proof: from the cache, or read from GitHub and located.
 * Callers must have checked `allowedClaim` first, so only files the report
 * vouches for are ever read.
 */

const HOUR_MS = 60 * 60 * 1_000;
/** GitHub reads for proofs across all visitors; the token's quota is shared with analyses. */
const PROOF_FETCHES_PER_HOUR = 300;

export async function resolveProof(report: AnalysisResult, repo: string, claim: ProofClaim, log: Logger): Promise<{ proof: CachedProof; cached: boolean }> {
  const username = report.profile.username;
  const key = claimKey(claim);
  const cached = await getCachedProof(username, repo, key, PROOF_VERSION);
  if (cached) return { proof: cached, cached: true };

  const limit = await consumeRateLimits([{ key: "proof:global:hour", limit: PROOF_FETCHES_PER_HOUR, windowMs: HOUR_MS }]);
  if (!limit.allowed) throw new AppError("Too many code proofs were opened in the last hour. Please try again later.", 429, "RATE_LIMITED", Math.ceil((limit.resetAt.getTime() - Date.now()) / 1_000));

  const project = report.projects.find((item) => item.name === repo);
  const files = await fetchProofFiles(username, repo, claim);
  if (!project || !files) throw new AppError(`${repo} is no longer on GitHub`, 404, "PROOF_NOT_FOUND");

  const located = locateProof(claim, files);
  const value = {
    commit: files.commit,
    repoUrl: project.url,
    found: located.found,
    snippets: located.snippets.map((snippet) => ({ ...snippet, url: snippetUrl(project.url, files.commit, snippet) })),
  };
  await storeProof(username, repo, key, PROOF_VERSION, value).catch((error) => log.error("proof_store_failed", { error }));
  return { proof: { ...value, explanation: null, fetchedAt: new Date().toISOString() }, cached: false };
}

export function proofResponse(report: AnalysisResult, repo: string, claim: ProofClaim, proof: CachedProof): ProofResponse {
  return proofResponseSchema.parse({
    username: report.profile.username,
    repo,
    repoUrl: proof.repoUrl,
    claim: claimKey(claim),
    label: claimLabel(claim),
    commit: proof.commit,
    found: proof.found,
    snippets: proof.snippets,
    explanation: proof.explanation,
    analyzedAt: report.meta.analyzedAt,
    fetchedAt: proof.fetchedAt,
  });
}
