import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { type ProofExplanation, proofSnippetSchema } from "@/lib/schemas";
import { insightsSourceSchema } from "@/lib/schemas";

/**
 * Cache of "Show me the code" proofs: the snippets read from GitHub at a
 * commit, plus the checked AI explanation when someone asked for one. It
 * keeps the GitHub token's quota safe and lets e2e tests run offline with
 * seeded rows. Proofs are re-read from GitHub after a day.
 */

export const PROOF_TTL_MS = 24 * 60 * 60 * 1_000;

const payloadSchema = z.object({
  repoUrl: z.string().url(),
  found: z.boolean(),
  snippets: z.array(proofSnippetSchema),
});

export type ProofPayload = z.infer<typeof payloadSchema>;

export interface CachedProof extends ProofPayload {
  commit: string;
  explanation: ProofExplanation | null;
  fetchedAt: string;
}

const id = (username: string, repo: string, claim: string, version: string) => ({ username: username.toLowerCase(), repo, claim, version });

export async function getCachedProof(username: string, repo: string, claim: string, version: string, now = new Date()): Promise<CachedProof | null> {
  const row = await prisma.proofSet.findUnique({ where: { username_repo_claim_version: id(username, repo, claim, version) } });
  if (!row || row.expiresAt <= now) return null;
  const payload = payloadSchema.safeParse(row.payload);
  if (!payload.success) return null;
  const source = insightsSourceSchema.safeParse(row.explanationSource);
  return {
    ...payload.data,
    commit: row.commit,
    explanation: row.explanation && source.success ? { text: row.explanation, source: source.data } : null,
    fetchedAt: row.createdAt.toISOString(),
  };
}

export async function storeProof(username: string, repo: string, claim: string, version: string, value: ProofPayload & { commit: string }, now = new Date()): Promise<void> {
  const key = id(username, repo, claim, version);
  const existing = await prisma.proofSet.findUnique({ where: { username_repo_claim_version: key } });
  // An explanation describes one commit's code; keep it only while the commit is the same.
  const keepExplanation = existing?.commit === value.commit;
  const data = {
    commit: value.commit,
    payload: { repoUrl: value.repoUrl, found: value.found, snippets: value.snippets } as unknown as Prisma.InputJsonValue,
    explanation: keepExplanation ? existing?.explanation : null,
    explanationSource: keepExplanation ? existing?.explanationSource : null,
    createdAt: now,
    expiresAt: new Date(now.getTime() + PROOF_TTL_MS),
  };
  await prisma.proofSet.upsert({ where: { username_repo_claim_version: key }, update: data, create: { ...key, ...data } });
  await prisma.proofSet.deleteMany({ where: { expiresAt: { lt: now } } });
}

export async function storeExplanation(username: string, repo: string, claim: string, version: string, explanation: ProofExplanation): Promise<void> {
  await prisma.proofSet.update({
    where: { username_repo_claim_version: id(username, repo, claim, version) },
    data: { explanation: explanation.text, explanationSource: explanation.source },
  });
}
