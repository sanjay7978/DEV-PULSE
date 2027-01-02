import { type Logger } from "@/lib/logger";
import { CODE_KEY, type CommitMoment, type Milestones, wantedMilestones } from "@/lib/milestones";
import { cachedEvents, deleteExpiredMilestones, getCachedMilestones, type MilestonePayload, storeMilestones } from "@/lib/milestones-cache";
import { isOptedOut } from "@/lib/opt-out";
import { type MomentWant, originStory, type StoryReport, wantedMoments } from "@/lib/origin-story";
import { consumeRateLimits } from "@/lib/rate-limit";
import { fetchMilestones, fetchMoments, MAX_MOMENT_REQUESTS, type RepoLookup } from "@/services/github/milestones";
import { fetchCode } from "@/services/github/then-now";

/**
 * The dates and commits behind Year in code: from the cache, and for what it doesn't
 * have, from GitHub. Never throws: without an answer the story says when the
 * project started instead.
 */

const HOUR_MS = 60 * 60 * 1_000;
/** Profiles looked up per hour across all visitors (up to MAX_MILESTONE_REQUESTS + MAX_MOMENT_REQUESTS each); the token's quota is shared with analyses. */
const LOOKUPS_PER_HOUR = 60;
const LOOKUP_BUDGET_MS = 40_000;

/** Marks a commit whose read failed, next to the milestone keys in a row's `failed` list. */
const momentKey = (want: MomentWant) => `moment:${want.keys[0]}`;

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

function withMoment(events: Milestones[string], want: MomentWant, moment: CommitMoment): Milestones[string] {
  // Stored under every key of the commit, so it is found whichever one the chapter starts with.
  return { ...events, ...Object.fromEntries(want.keys.flatMap((key) => (events[key] ? [[key, { ...events[key], moment }]] : []))) };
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
    // Which commits the story shows is only known once its dates are.
    const momentsLeft = () => wantedMoments(originStory(report, events)).filter((want) => !cached.get(want.repo)?.failed.includes(momentKey(want))).slice(0, MAX_MOMENT_REQUESTS);
    // "Then vs now" needs a snippet of the first and the latest project.
    const codeLeft = () => Object.values(originStory(report, events).ends ?? {}).filter((repo) => !(CODE_KEY in (events[repo] ?? {})) && !cached.get(repo)?.failed.includes(CODE_KEY));
    if (wants.length === 0 && momentsLeft().length === 0 && codeLeft().length === 0) return { events, work: null };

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
      const signal = AbortSignal.timeout(budgetMs);
      const results = wants.length === 0 ? [] : await fetchMilestones(username, wants, {
        signal,
        onRepo: (lookup) => {
          events[lookup.repo] = { ...events[lookup.repo], ...lookup.events };
        },
      });
      // The owner may have removed the profile while this ran.
      if (await isOptedOut(username)) return;
      const rows = new Map([...cached, ...results.map((lookup) => [lookup.repo, merged(lookup)] as const)]);
      await Promise.all(results.map((lookup) => storeMilestones(username, lookup.repo, rows.get(lookup.repo)!)));

      // Then the commits themselves. The dates are safe by now, whatever happens here.
      const [moments, code] = await Promise.all([
        fetchMoments(username, momentsLeft(), { signal }),
        Promise.all(codeLeft().map(async (repo) => ({ repo, event: await fetchCode(username, repo, report.projects.find((project) => project.name === repo)?.technologies ?? [], signal).catch(() => undefined) }))),
      ]);
      const touched = new Set<string>();
      for (const { repo, event } of code) {
        const row = rows.get(repo) ?? { events: {}, failed: [] };
        touched.add(repo);
        rows.set(repo, event === undefined ? { ...row, failed: [...row.failed, CODE_KEY] } : { ...row, events: { ...row.events, [CODE_KEY]: event } });
        if (event) events[repo] = { ...events[repo], [CODE_KEY]: event };
      }
      for (const { want, moment } of moments) {
        const row = rows.get(want.repo);
        if (!row) continue;
        touched.add(want.repo);
        rows.set(want.repo, moment ? { ...row, events: withMoment(row.events, want, moment) } : { ...row, failed: [...row.failed, momentKey(want)] });
        if (moment) events[want.repo] = withMoment(events[want.repo] ?? {}, want, moment);
      }
      if (touched.size > 0 && !(await isOptedOut(username))) await Promise.all([...touched].map((repo) => storeMilestones(username, repo, rows.get(repo)!)));
      await deleteExpiredMilestones();
      const answers = results.flatMap((lookup) => Object.values(lookup.events));
      log.info("milestones", { username, repos: results.length, dated: answers.filter(Boolean).length, unknown: answers.filter((event) => event === null).length, failed: results.reduce((sum, lookup) => sum + lookup.failed.length, 0), commits: moments.filter((item) => item.moment).length, snippets: moments.filter((item) => item.moment?.snippet).length, commits_failed: moments.filter((item) => !item.moment).length, ms: Date.now() - startedAt });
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
