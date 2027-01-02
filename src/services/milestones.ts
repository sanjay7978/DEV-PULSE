import { type Logger } from "@/lib/logger";
import { type Milestones, wantedMilestones } from "@/lib/milestones";
import { cachedEvents, deleteExpiredMilestones, getCachedMilestones, type MilestonePayload, storeMilestones } from "@/lib/milestones-cache";
import { isOptedOut } from "@/lib/opt-out";
import { consumeRateLimits } from "@/lib/rate-limit";
import type { AnalysisResult } from "@/lib/schemas";
import { fetchMilestones, type RepoLookup } from "@/services/github/milestones";

/**
 * The dates behind Year in code: from the cache, and for what it doesn't
 * have, from GitHub. Never throws: without an answer the story says when the
 * project started instead.
 */

const HOUR_MS = 60 * 60 * 1_000;
/** Profiles looked up per hour across all visitors (up to MAX_MILESTONE_REQUESTS each); the token's quota is shared with analyses. */
const LOOKUPS_PER_HOUR = 60;
const LOOKUP_BUDGET_MS = 40_000;

type StoryReport = Pick<AnalysisResult, "projects" | "technologies" | "profile">;

/** Only what is stored, for share images and anything else that mustn't wait or spend quota. */
export async function storedMilestones(username: string): Promise<Milestones> {
  return cachedEvents(await getCachedMilestones(username));
}

export interface MilestoneLookup {
  /** What is known right now; `work` adds to it as repos are answered. */
  events: Milestones;
  /** Settles when every answer is stored; null when nothing needed looking up. */
  work: Promise<void> | null;
}

/** Starts looking up what the cache doesn't have. Hand `work` to `after()` so it finishes even if nobody waits. */
export async function startMilestones(report: StoryReport, log: Logger, budgetMs = LOOKUP_BUDGET_MS): Promise<MilestoneLookup> {
  const username = report.profile.username;
  try {
    const cached = await getCachedMilestones(username);
    if (!cached) return { events: {}, work: null };
    const events = cachedEvents(cached);
    const wants = wantedMilestones(report).flatMap(({ repo, keys }) => {
      const known = cached.get(repo);
      const missing = keys.filter((key) => !known || (!(key in known.events) && !known.failed.includes(key)));
      return missing.length > 0 ? [{ repo, keys: missing }] : [];
    });
    if (wants.length === 0) return { events, work: null };

    const limit = await consumeRateLimits([{ key: "milestones:global:hour", limit: LOOKUPS_PER_HOUR, windowMs: HOUR_MS }]);
    if (!limit.allowed) {
      log.warn("milestones_rate_limited", { username });
      return { events, work: null };
    }
    const merged = (lookup: RepoLookup): MilestonePayload => {
      const known = cached.get(lookup.repo);
      return { events: { ...known?.events, ...lookup.events }, failed: [...(known?.failed ?? []), ...lookup.failed] };
    };
    // Marks the keys as being read, so a second visitor doesn't ask GitHub for the same dates.
    await Promise.all(wants.map(({ repo, keys }) => storeMilestones(username, repo, merged({ repo, events: {}, failed: keys }))));

    const work = (async () => {
      const startedAt = Date.now();
      const results = await fetchMilestones(username, wants, {
        signal: AbortSignal.timeout(budgetMs),
        onRepo: (lookup) => {
          events[lookup.repo] = { ...events[lookup.repo], ...lookup.events };
        },
      });
      // The owner may have removed the profile while this ran.
      if (await isOptedOut(username)) return;
      await Promise.all(results.map((lookup) => storeMilestones(username, lookup.repo, merged(lookup))));
      await deleteExpiredMilestones();
      const answers = results.flatMap((lookup) => Object.values(lookup.events));
      log.info("milestones", { username, repos: results.length, dated: answers.filter(Boolean).length, unknown: answers.filter((event) => event === null).length, failed: results.reduce((sum, lookup) => sum + lookup.failed.length, 0), ms: Date.now() - startedAt });
    })().catch((error) => log.error("milestones_failed", { username, error }));
    return { events, work };
  } catch (error) {
    log.error("milestones_failed", { username, error });
    return { events: {}, work: null };
  }
}

/** The dates known after waiting at most `waitMs`; the rest keep loading in `work`. */
export async function waitForMilestones({ events, work }: MilestoneLookup, waitMs: number): Promise<Milestones> {
  if (work) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([work, new Promise((resolve) => { timer = setTimeout(resolve, waitMs); })]);
    clearTimeout(timer);
  }
  return structuredClone(events);
}
