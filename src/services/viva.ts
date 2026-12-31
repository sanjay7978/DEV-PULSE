import { getRateLimitEnv } from "@/lib/env";
import { AppError } from "@/lib/errors";
import type { Logger } from "@/lib/logger";
import { allowedTechnologies } from "@/lib/proof";
import { consumeRateLimits } from "@/lib/rate-limit";
import { type AnalysisResult, type InsightsSource, type VivaCodeMode, type VivaQuestion, type VivaQuestionsResponse, vivaQuestionsResponseSchema } from "@/lib/schemas";
import { type Candidate, mixQuestions, pickSnippet, projectQuestions, selectSnippets, vivaAnswerContext, vivaRepos, withPermalink } from "@/lib/viva";
import { type CachedViva, cleanupExpiredVivaSets, getVivaSet, storeVivaSet } from "@/lib/viva-cache";
import { fetchVivaFiles, fetchVivaLineAuthors } from "@/services/github/viva-files";
import { configuredProviders, isCoolingDown } from "@/services/ai/fallback";
import { writeVivaQuestions } from "@/services/ai/viva-questions";

/**
 * Resolves an AI Viva question set: from the cache, or by reading the
 * candidate's best source files from GitHub, picking a window of each,
 * writing a question per window (AI when allowed, templates otherwise),
 * mixing in questions about the projects as a whole, and storing the set. A
 * report with no readable source files gets project questions only, with a
 * reason; that set is stored too, with a short TTL (see viva-cache), so a
 * refresh in the next minutes doesn't spend more GitHub reads.
 */

const HOUR_MS = 60 * 60 * 1_000;
const DAY_MS = 24 * HOUR_MS;
/** Leave time for the 25-second AI budget and the final database write. */
const READ_BUDGET_MS = 24_000;
export const VIVA_PER_USER_PER_HOUR = 10;
/** GitHub reads for vivas across all visitors; the token's quota is shared with analyses, proofs and X-rays. */
export const VIVA_FETCHES_PER_HOUR = 60;

const NO_ATTRIBUTED_CODE_REASON = "GitHub's commit history did not attribute most lines in any sampled excerpt to this profile. Choose public excerpts to be asked about code.";
export const NO_CODE_REASON = "We couldn't find readable source files in this profile's own projects to ask about.";

function retryAfter(resetAt: Date): number {
  return Math.max(1, Math.ceil((resetAt.getTime() - Date.now()) / 1_000));
}

export interface ResolvedViva {
  response: VivaQuestionsResponse;
  cached: boolean;
}

// Concurrent starts on the same instance share one generation. Across
// instances, the first start takes a short claim in Postgres (the atomic
// rate-limit table, one slot) and the others wait for its published set
// instead of spending GitHub reads and AI calls on a second one. If the
// claimant fails or takes too long, a waiter generates its own; each set
// still has its own immutable ID, so grading never mixes them.
const pending = new Map<string, Promise<ResolvedViva>>();

/** How long a generation claim holds, how long a waiter waits for its set, and how often it looks. */
export const VIVA_CLAIM_MS = 60_000;
export const VIVA_CLAIM_WAIT_MS = 20_000;
export const VIVA_CLAIM_POLL_MS = 500;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForPublished(username: string, analyzedAt: string, codeMode: VivaCodeMode): Promise<CachedViva | null> {
  for (let waited = 0; waited < VIVA_CLAIM_WAIT_MS; waited += VIVA_CLAIM_POLL_MS) {
    await sleep(VIVA_CLAIM_POLL_MS);
    const hit = await getVivaSet(username, analyzedAt, codeMode);
    if (hit) return hit;
  }
  return null;
}

async function claimThenGenerate(report: AnalysisResult, repos: ReturnType<typeof vivaRepos>, log: Logger, codeMode: VivaCodeMode, cacheKey: string): Promise<ResolvedViva> {
  const username = report.profile.username;
  const claim = await consumeRateLimits([{ key: `viva:generate:${cacheKey}`, limit: 1, windowMs: VIVA_CLAIM_MS }]);
  if (!claim.allowed) {
    const published = await waitForPublished(username, report.meta.analyzedAt, codeMode);
    if (published) {
      log.info("viva_claim_waited", { codeMode });
      return { response: toResponse(username, published, codeMode), cached: true };
    }
    log.warn("viva_claim_timed_out", { codeMode });
  }
  return generateViva(report, repos, log, codeMode);
}

export async function resolveViva(report: AnalysisResult, log: Logger, { userId, codeMode = "public" }: { userId: string; codeMode?: VivaCodeMode }): Promise<ResolvedViva> {
  const username = report.profile.username;
  const analyzedAt = report.meta.analyzedAt;

  const hit = await getVivaSet(username, analyzedAt, codeMode);
  if (hit) return { response: toResponse(username, hit, codeMode), cached: true };

  const repos = vivaRepos(report);
  if (repos.length > 0) {
    const perUser = await consumeRateLimits([{ key: `viva:user:${userId}`, limit: VIVA_PER_USER_PER_HOUR, windowMs: HOUR_MS }]);
    if (!perUser.allowed) throw new AppError("You've started a lot of vivas this hour. Please try again later.", 429, "RATE_LIMITED", retryAfter(perUser.resetAt));
  }

  const cacheKey = JSON.stringify([username.toLowerCase(), analyzedAt, codeMode]);
  const existing = pending.get(cacheKey);
  if (existing) return existing;
  const started = claimThenGenerate(report, repos, log, codeMode, cacheKey);
  pending.set(cacheKey, started);
  try {
    return await started;
  } finally {
    pending.delete(cacheKey);
  }
}

async function generateViva(report: AnalysisResult, repos: ReturnType<typeof vivaRepos>, log: Logger, codeMode: VivaCodeMode): Promise<ResolvedViva> {
  const username = report.profile.username;
  const analyzedAt = report.meta.analyzedAt;
  // A different request may have published during the per-user quota check.
  const hit = await getVivaSet(username, analyzedAt, codeMode);
  if (hit) return { response: toResponse(username, hit, codeMode), cached: true };

  if (repos.length > 0) {
    const global = await consumeRateLimits([{ key: "viva:global:hour", limit: VIVA_FETCHES_PER_HOUR, windowMs: HOUR_MS }]);
    if (!global.allowed) throw new AppError("Too many vivas were started in the last hour. Please try again later.", 429, "RATE_LIMITED", retryAfter(global.resetAt));
  }

  const signal = AbortSignal.timeout(READ_BUDGET_MS);
  const read = await Promise.allSettled(
    repos.map(async (repo) => {
      const files = await fetchVivaFiles(username, repo.name, repo.technologies, signal);
      if (!files) return null;
      const lineAuthors = files.files.length > 0
        ? await fetchVivaLineAuthors(username, repo.name, files, signal).catch((error) => {
          log.warn("viva_blame_failed", { error: error instanceof AppError ? error.code : "unknown" });
          return null;
        })
        : new Map();
      const incomplete = files.files.some((file) => !lineAuthors?.has(file.path));
      const candidates: Candidate[] = files.files.flatMap((file) => {
        const snippet = pickSnippet(file.path, file.text, repo.technologies, {
          lineAuthors: lineAuthors?.get(file.path),
          owner: username,
          requireOwner: codeMode === "commit",
        });
        return snippet ? [{ repo: repo.name, snippet }] : [];
      });
      return { repo, commit: files.commit, candidates, incomplete };
    }),
  );
  const failed = read.filter((item) => item.status === "rejected").length;
  const found = read.flatMap((item) => (item.status === "fulfilled" && item.value ? [item.value] : []));
  const incompleteBlame = codeMode === "commit" && found.some((entry) => entry.incomplete);
  const partial = failed > 0 || incompleteBlame;
  const selected = selectSnippets(found.flatMap((item) => item.candidates));
  const commitByRepo = Object.fromEntries(found.map((item) => [item.repo.name, item.commit]));
  if (failed > 0) log.warn("viva_repos_failed", { failed, repos: repos.length });
  if (partial && selected.length === 0) {
    throw new AppError(
      incompleteBlame
        ? "GitHub could not supply all commit history for this viva. Retry or choose public excerpts."
        : failed === repos.length
          ? "GitHub could not supply the code for this viva. Please retry."
          : "Some code could not be read from GitHub, and the remaining sample had no usable excerpts. Please retry.",
      503,
      "SERVICE_UNAVAILABLE",
    );
  }

  let codeQuestions: VivaQuestion[] = [];
  let source: InsightsSource = "rules";
  let aiAllowed = false;
  let rejected = 0;
  if (selected.length > 0) {
    const providers = configuredProviders();
    aiAllowed = providers.some((provider) => !isCoolingDown(provider.name)) &&
      (await consumeRateLimits([{ key: "ai:global:day", limit: getRateLimitEnv().AI_DAILY_CALL_LIMIT, windowMs: DAY_MS }])).allowed;
    const inputs = selected.map((item) => ({ repo: item.repo, snippet: item.snippet, allowed: allowedTechnologies(report, item.repo) }));
    const outcome = await writeVivaQuestions(inputs, { aiAllowed, providers });
    source = outcome.source;
    rejected = outcome.rejected.length;
    codeQuestions = selected.map((item, index) => {
      const repo = found.find((entry) => entry.repo.name === item.repo)!;
      const question: VivaQuestion = {
        repo: item.repo,
        question: outcome.questions[index].question,
        focus: "strength",
        outline: outcome.questions[index].outline,
        source: outcome.questions[index].source,
        snippet: withPermalink(item.snippet, repo.repo.url, repo.commit),
      };
      return { ...question, answerContext: vivaAnswerContext(question, report) };
    });
    log.info("viva_written", { username, repos: found.length, questions: codeQuestions.length, ai: codeQuestions.filter((q) => q.source === "ai").length, rejected, aiAllowed, attempts: outcome.attempts });
  } else {
    log.info("viva_no_code", { username, repos: repos.length, read: found.length });
  }

  const questions = mixQuestions(codeQuestions, projectQuestions(report));
  const set = { questions, source, analyzedAt, commitByRepo, partial };
  const persisted = await storeVivaSet(username, set, codeMode);
  await cleanupExpiredVivaSets().catch((error) => log.error("viva_cleanup_failed", { error }));
  return { response: toResponse(username, { ...set, ...persisted }, codeMode), cached: false };
}

function toResponse(username: string, { id, analyzedAt, source, questions, generatedAt, partial }: CachedViva, codeMode: VivaCodeMode): VivaQuestionsResponse {
  const noCode = codeMode === "commit" ? NO_ATTRIBUTED_CODE_REASON : NO_CODE_REASON;
  return vivaQuestionsResponseSchema.parse({ id, username, analyzedAt, source, questions, reason: questions.some((question) => question.snippet) ? null : noCode, generatedAt, partial });
}
