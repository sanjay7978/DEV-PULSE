import { SECRET_PATTERNS } from "@/engine/evidence";
import { GENERATED_TEXT, isBlockedPath, isShowable, MAX_MOMENT_LINES } from "@/lib/commit-moment";
import { CODE_KEY, type CommitMoment, type MilestoneEvent, type Milestones } from "@/lib/milestones";
import type { OriginStory } from "@/lib/origin-story";
import { COMMENT_LINE, CONTROL_FLOW, definitionOf } from "@/lib/viva";

/**
 * "Then vs now": a few lines from the first project beside a few from the
 * latest. Pure. Every line shown was last changed by the profile's owner, by
 * GitHub's own blame, and the newest of those changes dates the snippet.
 * Two good snippets or nothing.
 */

/** Less time than this between the two isn't a "then" and a "now". */
export const MIN_DAYS_APART = 30;
const MIN_CODE_LINES = 4;
/** A definition and something that happens in it: below this a snippet is only scaffolding. */
const MIN_SCORE = 5;
const WHOLE_BONUS = 2;

/** Who last changed a line, and on which day by their own clock. */
export interface LineOrigin {
  login: string | null;
  date: string | null;
}

const CLOSER = /^[\s)\]};,]*$/;
const STEP = /\b(?:if|else|for|while|return|await|yield|switch|match|with)\b/;
const indentOf = (text: string) => /^\s*/.exec(text)![0].replace(/\t/g, "    ").length;

/** One function or class from its first line: to its end, or as many lines as fit. `whole` when it fits. */
function blockAt(lines: string[], start: number): { end: number; whole: boolean } {
  const indent = indentOf(lines[start]);
  let end = start + 1;
  while (end < lines.length && end - start < MAX_MOMENT_LINES) {
    const text = lines[end];
    if (text.trim() && indentOf(text) <= indent) return { end: CLOSER.test(text) ? end + 1 : end, whole: true };
    end += 1;
  }
  return { end, whole: end === lines.length };
}

function scoreOf(text: string): number {
  if (!text.trim() || COMMENT_LINE.test(text) || CLOSER.test(text)) return 0;
  return 0.4 + (definitionOf(text) ? 1 : 0) + (CONTROL_FLOW.test(text) || STEP.test(text) ? 1 : 0);
}

/** The most telling lines the owner wrote in these files, and the day they last changed; null when none are good enough to show. */
export function pickCode(owner: string, commit: string, files: Array<{ path: string; text: string; origins: ReadonlyMap<number, LineOrigin> }>): MilestoneEvent | null {
  let best: { score: number; date: string; snippet: NonNullable<CommitMoment["snippet"]> } | null = null;
  for (const { path, text, origins } of files) {
    if (isBlockedPath(path) || GENERATED_TEXT.test(text.slice(0, 600)) || SECRET_PATTERNS.some(({ pattern }) => pattern.test(text))) continue;
    const all = text.split(/\r?\n/);
    for (let start = 0; start < all.length; start += 1) {
      if (!definitionOf(all[start]) || COMMENT_LINE.test(all[start])) continue;
      const found = blockAt(all, start);
      let { end } = found;
      while (!all[end - 1].trim()) end -= 1;
      const block = all.slice(start, end);
      const written = block.flatMap((line, index) => (line.trim() ? [origins.get(start + index + 1)] : []));
      if (!written.every((origin) => origin?.date && origin.login?.toLowerCase() === owner.toLowerCase()) || !block.every((line) => isShowable(line))) continue;
      const scores = block.map(scoreOf);
      // A whole function reads better than the start of a longer one.
      const score = scores.reduce((sum, value) => sum + value, 0) + (found.whole ? WHOLE_BONUS : 0);
      if (scores.filter((value) => value > 0).length < MIN_CODE_LINES || score < MIN_SCORE || score <= (best?.score ?? 0)) continue;
      best = { score, date: written.map((origin) => origin!.date!).sort().at(-1)!, snippet: { path, lines: block.map((line, index) => ({ n: start + index + 1, text: line, hit: false })) } };
    }
  }
  return best && { date: best.date, commit, moment: { message: null, snippet: best.snippet } };
}

export interface CodeSide {
  repo: string;
  date: string;
  commit: string;
  snippet: NonNullable<CommitMoment["snippet"]>;
}

/** Both sides, or null when either has no good snippet or they are too close in time. */
export function thenNow(story: Pick<OriginStory, "ends">, milestones: Milestones): { then: CodeSide; now: CodeSide } | null {
  if (!story.ends) return null;
  const side = (repo: string): CodeSide | null => {
    const event = milestones[repo]?.[CODE_KEY];
    return event?.moment?.snippet ? { repo, date: event.date, commit: event.commit, snippet: event.moment.snippet } : null;
  };
  const then = side(story.ends.first);
  const now = side(story.ends.latest);
  return then && now && Date.parse(now.date) - Date.parse(then.date) >= MIN_DAYS_APART * 86_400_000 ? { then, now } : null;
}
