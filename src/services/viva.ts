import { getRateLimitEnv } from "@/lib/env";
import { AppError } from "@/lib/errors";
import type { Logger } from "@/lib/logger";
import { allowedTechnologies } from "@/lib/proof";
import { consumeRateLimits } from "@/lib/rate-limit";
import { type AnalysisResult, type InsightsSource, type VivaQuestion, type VivaQuestionsResponse, vivaQuestionsResponseSchema } from "@/lib/schemas";
import { type Candidate, pickSnippet, selectSnippets, vivaRepos, withPermalink } from "@/lib/viva";
import { getVivaSet, storeVivaSet } from "@/lib/viva-cache";
import { fetchVivaFiles } from "@/services/github/viva-files";
import { writeVivaQuestions } from "@/services/ai/viva-questions";

/**
 * Resolves an AI Viva question set: from the cache, or by reading the
 * candidate's best source files from GitHub, picking a window of each,
 * writing a question per window (AI when allowed, templates otherwise) and
 * storing the set. A report with no readable source files gets an empty set
 * with a reason; it is stored too, with a short TTL (see viva-cache), so a
 * refresh in the next minutes doesn't spend more GitHub reads.
 */

const HOUR_MS = 60 * 60 * 1_000;
const DAY_MS = 24 * HOUR_MS;
export const VIVA_PER_USER_PER_HOUR = 10;
/** GitHub reads for vivas across all visitors; the token's quota is shared with analyses, proofs and X-rays. */
export const VIVA_FETCHES_PER_HOUR = 60;

export const NO_CODE_REASON = "We couldn't find readable source files in this profile's own projects to ask about.";

function retryAfter(resetAt: Date): number {
  return Math.max(1, Math.ceil((resetAt.getTime() - Date.now()) / 1_000));
}

export interface ResolvedViva {
  response: VivaQuestionsResponse;
  cached: boolean;
}

export async function resolveViva(report: AnalysisResult, log: Logger, { userId }: { userId: string }): Promise<ResolvedViva> {
  const username = report.profile.username;
  const analyzedAt = report.meta.analyzedAt;

  const hit = await getVivaSet(username, analyzedAt);
  if (hit) return { response: toResponse(username, hit.analyzedAt, hit.source, hit.questions, hit.generatedAt), cached: true };

  const [perUser, global] = await Promise.all([
    consumeRateLimits([{ key: `viva:user:${userId}`, limit: VIVA_PER_USER_PER_HOUR, windowMs: HOUR_MS }]),
    consumeRateLimits([{ key: "viva:global:hour", limit: VIVA_FETCHES_PER_HOUR, windowMs: HOUR_MS }]),
  ]);
  if (!perUser.allowed) throw new AppError("You've started a lot of vivas this hour. Please try again later.", 429, "RATE_LIMITED", retryAfter(perUser.resetAt));
  if (!global.allowed) throw new AppError("Too many vivas were started in the last hour. Please try again later.", 429, "RATE_LIMITED", retryAfter(global.resetAt));

  // Read each repo's best files; a repo that fails (gone, timeout) is skipped.
  const repos = vivaRepos(report);
  const read = await Promise.all(
    repos.map(async (repo) => {
      try {
        const files = await fetchVivaFiles(username, repo.name, repo.technologies);
        if (!files) return null;
        const candidates: Candidate[] = files.files.flatMap((file) => {
          const snippet = pickSnippet(file.path, file.text, repo.technologies);
          return snippet ? [{ repo: repo.name, snippet }] : [];
        });
        return { repo, commit: files.commit, candidates };
      } catch (error) {
        log.warn("viva_repo_failed", { repo: repo.name, error });
        return null;
      }
    }),
  );
  const found = read.flatMap((item) => (item ? [item] : []));
  const selected = selectSnippets(found.flatMap((item) => item.candidates));
  const commitByRepo = Object.fromEntries(found.map((item) => [item.repo.name, item.commit]));

  let questions: VivaQuestion[] = [];
  let source: InsightsSource = "rules";
  let aiAllowed = false;
  let rejected = 0;
  if (selected.length > 0) {
    const ai = await consumeRateLimits([{ key: "ai:global:day", limit: getRateLimitEnv().AI_DAILY_CALL_LIMIT, windowMs: DAY_MS }]);
    aiAllowed = ai.allowed;
    const inputs = selected.map((item) => ({ repo: item.repo, snippet: item.snippet, allowed: allowedTechnologies(report, item.repo) }));
    const outcome = await writeVivaQuestions(inputs, { aiAllowed });
    source = outcome.source;
    rejected = outcome.rejected.length;
    questions = selected.map((item, index) => {
      const repo = found.find((entry) => entry.repo.name === item.repo)!;
      return {
        repo: item.repo,
        question: outcome.questions[index].question,
        outline: outcome.questions[index].outline,
        source: outcome.questions[index].source,
        snippet: withPermalink(item.snippet, repo.repo.url, repo.commit),
      };
    });
    log.info("viva_written", { username, repos: found.length, questions: questions.length, ai: questions.filter((q) => q.source === "ai").length, rejected, aiAllowed, attempts: outcome.attempts });
  } else {
    log.info("viva_no_code", { username, repos: repos.length, read: found.length });
  }

  const generatedAt = new Date().toISOString();
  await storeVivaSet(username, { questions, source, analyzedAt, commitByRepo }).catch((error) => log.error("viva_store_failed", { error }));
  return { response: toResponse(username, analyzedAt, source, questions, generatedAt), cached: false };
}

export function toResponse(username: string, analyzedAt: string, source: InsightsSource, questions: VivaQuestion[], generatedAt: string): VivaQuestionsResponse {
  return vivaQuestionsResponseSchema.parse({ username, analyzedAt, source, questions, reason: questions.length === 0 ? NO_CODE_REASON : null, generatedAt });
}
