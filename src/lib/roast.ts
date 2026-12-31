import { isLayered } from "@/lib/achievements";
import { devCard } from "@/lib/dev-card";
import { article } from "@/lib/origin-story";
import type { ReportTabId } from "@/lib/report-tabs";
import type { AnalysisResult } from "@/lib/schemas";
import { ownOriginals } from "@/lib/versus";
import { formatDay, pluralize, wrappedStats } from "@/lib/wrapped";

/**
 * Roast or toast: one playful line about a profile, with the receipts. Pure
 * and deterministic, no AI. Every line comes from a rule that fires only when
 * the report's numbers back it, and it teases the code, never the person.
 * Toasts count only original repos the developer mostly wrote and
 * technologies proven in code, so forks and README mentions can't be toasted.
 */

export const MODES = ["roast", "toast"] as const;
export type RoastMode = (typeof MODES)[number];
/** Longest line, so it fits a share card and a tweet. */
export const MAX_LINE = 140;
/** Practice roasts ("no tests anywhere") need at least this many own projects, so a new account isn't dunked on. */
export const MIN_OWN_FOR_ROAST = 2;
const REPO_NAME_MAX = 28;

export type ProofKind = "tests" | "ci" | "types";

export interface RoastLine {
  id: string;
  mode: RoastMode;
  text: string;
  /** The receipts: one plain sentence of numbers. */
  receipt: string;
  repos: string[];
  /** A "show me the code" target, when one applies. */
  proof: { repo: string; claim: ProofKind } | null;
  /** The report tab that shows the evidence. */
  tab: ReportTabId;
}

export type RoastReport = AnalysisResult;

type Project = RoastReport["projects"][number];

interface Context {
  report: RoastReport;
  seed: string;
  own: Project[];
  ownNames: Set<string>;
  strongTech: string[];
  weakTech: string[];
  stats: ReturnType<typeof wrappedStats>;
  /** Own originals named in a signal's evidence, in evidence order. */
  ownEvidence: (id: string) => string[];
}

type Draft = Omit<RoastLine, "id" | "mode" | "text"> & { texts: string[] };

interface Rule {
  id: string;
  mode: RoastMode;
  test: (context: Context) => Draft | null;
}

/** A short repo name for a line; the full name stays in the receipts. */
export function shortName(name: string, max = REPO_NAME_MAX): string {
  return name.length > max ? `${name.slice(0, max - 1)}…` : name;
}

const percent = (share: number) => Math.round(share * 100);
const num = (value: number) => value.toLocaleString("en-US");
const listNames = (names: string[]) => (names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
/** "A, B, C and 4 more". */
const listSome = (names: string[], max: number) => (names.length <= max ? listNames(names) : `${names.slice(0, max).join(", ")} and ${names.length - max} more`);

function hash(text: string): number {
  let value = 2166136261;
  for (const char of text) value = Math.imul(value ^ char.charCodeAt(0), 16777619);
  return value >>> 0;
}

/** Days from the last contribution to the end of the calendar; null without a calendar or any contribution. */
function daysSinceLast(days: number[]): number | null {
  for (let index = days.length - 1; index >= 0; index--) if (days[index] > 0) return days.length - 1 - index;
  return null;
}

const draft = (texts: string[], receipt: string, extra: Partial<Omit<Draft, "texts" | "receipt">> = {}): Draft => ({
  texts,
  receipt,
  repos: extra.repos ?? [],
  proof: extra.proof ?? null,
  tab: extra.tab ?? "overview",
});

export const RULES: Rule[] = [
  // Roasts, best first.
  {
    id: "no-tests",
    mode: "roast",
    test: ({ own }) => {
      if (own.length < MIN_OWN_FOR_ROAST || own.some((project) => project.practices.tests)) return null;
      return draft(
        [`${own.length} projects, 0 test suites. Bold. Production is the test suite.`, `${own.length} projects and not one test. You trust yourself. That makes one of us.`],
        `None of the ${own.length} original projects you mostly wrote has an automated test suite.`,
        { tab: "skills" },
      );
    },
  },
  {
    id: "no-ci",
    mode: "roast",
    test: ({ own }) => {
      if (own.length < MIN_OWN_FOR_ROAST || own.some((project) => project.practices.ci)) return null;
      return draft(
        [`No CI anywhere. "Works on my machine" is the deployment strategy.`, `${own.length} projects, zero pipelines. Every push is a leap of faith.`],
        `None of the ${own.length} original projects runs checks automatically on push.`,
        { tab: "skills" },
      );
    },
  },
  {
    id: "few-tests",
    mode: "roast",
    test: ({ own }) => {
      const tested = own.filter((project) => project.practices.tests);
      if (own.length < 3 || tested.length === 0 || tested.length / own.length >= 0.34) return null;
      const rest = own.length - tested.length;
      return draft(
        [`Tests in ${tested.length} of ${own.length} projects. The other ${rest} are running on vibes.`],
        `${pluralize(tested.length, "original project")} out of ${own.length} ${tested.length === 1 ? "has" : "have"} a test suite.`,
        { repos: tested.slice(0, 3).map((project) => project.name), proof: { repo: tested[0].name, claim: "tests" }, tab: "skills" },
      );
    },
  },
  {
    id: "readme-only",
    mode: "roast",
    test: ({ weakTech }) => {
      if (weakTech.length < 2) return null;
      const names = weakTech.slice(0, 3);
      return draft(
        [`${listNames(names)} in a README, never in a manifest. Manifesting, not deploying.`, `${listNames(names)}: mentioned, never installed. Vision board energy.`],
        `${pluralize(weakTech.length, "technology", "technologies")} only appear in text, never in dependencies or config: ${listSome(weakTech, 5)}.`,
        { tab: "skills" },
      );
    },
  },
  {
    id: "forks",
    mode: "roast",
    test: ({ report }) => {
      const { forks, original } = report.repoStats;
      if (forks < 3 || forks <= original) return null;
      return draft([`${forks} forks, ${original} originals. Collecting other people's homework is still a hobby.`], `${pluralize(forks, "fork")} and ${pluralize(original, "original repo")} among the repos inspected.`, {
        tab: "projects",
      });
    },
  },
  {
    id: "burst",
    mode: "roast",
    test: ({ stats }) => {
      if (stats.activeDays < 10 || stats.burstShare < 0.5) return null;
      return draft(
        [`${percent(stats.burstShare)}% of the year's contributions in ${stats.burstDays} days. Deadline-driven development.`],
        `${percent(stats.burstShare)}% of ${pluralize(stats.total, "contribution")} in the last year came on the busiest ${pluralize(stats.burstDays, "day")}.`,
      );
    },
  },
  {
    id: "weekend",
    mode: "roast",
    test: ({ stats }) => {
      if (stats.total < 30 || stats.weekendShare < 0.4) return null;
      return draft(
        [`${percent(stats.weekendShare)}% of contributions land on weekends. Monday you owes Saturday you an apology.`],
        `${percent(stats.weekendShare)}% of the last year's ${pluralize(stats.total, "contribution")} were on Saturdays and Sundays.`,
      );
    },
  },
  {
    id: "tiny-projects",
    mode: "roast",
    test: ({ own }) => {
      const tiny = own.filter((project) => project.commits !== null && project.commits <= 2);
      if (tiny.length < 4) return null;
      return draft(
        [`${tiny.length} projects with 2 commits or fewer. Initial commit, final commit.`],
        `${pluralize(tiny.length, "original project")} have at most 2 authored commits.`,
        { repos: tiny.slice(0, 3).map((project) => project.name), tab: "projects" },
      );
    },
  },
  {
    id: "no-license",
    mode: "roast",
    test: ({ own, ownEvidence }) => {
      if (own.length < MIN_OWN_FOR_ROAST || ownEvidence("license").length > 0) return null;
      return draft([`No license on ${own.length} projects. Legally, nobody's allowed to use your code.`], `None of the ${own.length} original projects has a license file.`);
    },
  },
  {
    id: "no-demo",
    mode: "roast",
    test: ({ own, ownEvidence }) => {
      if (own.length < 3 || ownEvidence("live-demo").length > 0) return null;
      return draft([`${own.length} projects and not one live link. "Trust me, it works."`], `None of the ${own.length} original projects links a live demo.`, { tab: "projects" });
    },
  },
  {
    id: "empty",
    mode: "roast",
    test: ({ report }) => {
      const { empty } = report.repoStats;
      if (empty < 2) return null;
      return draft([`${empty} empty repos. Ideas: plentiful. Commits: pending.`], `${pluralize(empty, "repo")} with no code among the repos inspected.`, { tab: "projects" });
    },
  },
  {
    id: "one-language",
    mode: "roast",
    test: ({ stats, own }) => {
      const top = stats.languages[0];
      if (!top || own.length < MIN_OWN_FOR_ROAST || top.share < 0.85) return null;
      return draft([`${top.name} is ${percent(top.share)}% of the code. Loyalty is a virtue. So is range.`], `${top.name} makes up ${percent(top.share)}% of the programming-language code.`, { tab: "skills" });
    },
  },
  {
    id: "tutorials",
    mode: "roast",
    test: ({ report }) => {
      const { tutorial } = report.repoStats;
      if (tutorial < 2) return null;
      return draft([`${tutorial} tutorial repos. The to-do app market is saturated, but you did your part.`], `${pluralize(tutorial, "repo")} classified as tutorial projects.`, { tab: "projects" });
    },
  },
  {
    id: "stale",
    mode: "roast",
    test: ({ stats }) => {
      const since = daysSinceLast(stats.days);
      if (since === null || since < 60) return null;
      return draft([`${since} days since the last contribution. The repos aren't dead, they're resting.`], `The last contribution on the calendar was ${pluralize(since, "day")} before it ends.`);
    },
  },
  {
    id: "quiet",
    mode: "roast",
    test: ({ stats }) => {
      if (stats.from === null || stats.activeDays === 0 || stats.activeDays >= 15) return null;
      return draft([`${stats.activeDays} active days in a year. Rare, like a collectible.`], `${pluralize(stats.activeDays, "day")} with contributions in the last year.`);
    },
  },

  // Toasts, best first.
  {
    id: "tested",
    mode: "toast",
    test: ({ own }) => {
      const tested = own.filter((project) => project.practices.tests);
      if (tested.length < 2 || tested.length / own.length < 0.5) return null;
      return draft(
        [`Tests in ${tested.length} of ${own.length} projects. Someone sleeps well at night.`],
        `${tested.length} of ${own.length} original projects have an automated test suite.`,
        { repos: tested.slice(0, 3).map((project) => project.name), proof: { repo: tested[0].name, claim: "tests" }, tab: "skills" },
      );
    },
  },
  {
    id: "rarity",
    mode: "toast",
    test: ({ report }) => {
      const { rarity } = devCard(report);
      if (rarity.tier !== "legendary" && rarity.tier !== "epic") return null;
      return draft([`Rated ${rarity.label} on the dev card. Pack-opening material.`], `${rarity.label} on the dev card: ${rarity.reason.charAt(0).toLowerCase()}${rarity.reason.slice(1)}.`);
    },
  },
  {
    id: "ci",
    mode: "toast",
    test: ({ own }) => {
      const piped = own.filter((project) => project.practices.ci);
      if (piped.length === 0) return null;
      const first = piped[0];
      return draft(
        piped.length === 1
          ? [`${shortName(first.name)} runs its checks on every push. Robots double-check your work.`]
          : [`CI on ${piped.length} projects. Robots double-check your work.`],
        `${pluralize(piped.length, "original project")} ${piped.length === 1 ? "runs" : "run"} checks automatically on push.`,
        { repos: piped.slice(0, 3).map((project) => project.name), proof: { repo: first.name, claim: "ci" }, tab: "skills" },
      );
    },
  },
  {
    id: "streak",
    mode: "toast",
    test: ({ stats }) => {
      const streak = stats.longestStreak;
      if (!streak || streak.length < 7) return null;
      return draft(
        [`${article(streak.length)} ${streak.length}-day streak. Consistency is a superpower and you have it.`],
        `Contributions every day from ${formatDay(streak.start)} to ${formatDay(streak.end)}.`,
      );
    },
  },
  {
    id: "commitment",
    mode: "toast",
    test: ({ own }) => {
      const biggest = [...own].sort((a, b) => (b.commits ?? 0) - (a.commits ?? 0) || a.name.localeCompare(b.name))[0];
      if (!biggest || (biggest.commits ?? 0) < 50) return null;
      return draft(
        [`${num(biggest.commits ?? 0)} commits on ${shortName(biggest.name)}. That's not a side project, that's a commitment.`],
        `${pluralize(biggest.commits ?? 0, "authored commit")} on ${biggest.name}, the most of any original project.`,
        { repos: [biggest.name], tab: "projects" },
      );
    },
  },
  {
    id: "live-demos",
    mode: "toast",
    test: ({ ownEvidence }) => {
      const demos = ownEvidence("live-demo");
      if (demos.length < 2) return null;
      return draft([`${demos.length} live demos. You don't just write code, you ship it.`], `${pluralize(demos.length, "original project")} link a live demo.`, {
        repos: demos.slice(0, 3),
        tab: "projects",
      });
    },
  },
  {
    id: "full-stack",
    mode: "toast",
    test: ({ ownEvidence }) => {
      const layered = ownEvidence("multi-layer");
      if (layered.length < 2) return null;
      return draft(
        [`${layered.length} apps with real layers underneath. Not just a pretty frontend.`],
        `${pluralize(layered.length, "original project")} combine several layers (like a database, an API and auth) in their dependencies.`,
        { repos: layered.slice(0, 3), tab: "projects" },
      );
    },
  },
  {
    id: "typed",
    mode: "toast",
    test: ({ ownEvidence }) => {
      const typed = ownEvidence("type-safety");
      if (typed.length < 2) return null;
      return draft([`Static types in ${typed.length} projects. The compiler is on your side.`], `${pluralize(typed.length, "original project")} use static typing.`, {
        repos: typed.slice(0, 3),
        proof: { repo: typed[0], claim: "types" },
        tab: "skills",
      });
    },
  },
  {
    id: "range",
    mode: "toast",
    test: ({ strongTech }) => {
      if (strongTech.length < 8) return null;
      return draft([`${strongTech.length} technologies proven in real code, not just a README. That's range.`], `${pluralize(strongTech.length, "technology", "technologies")} found in dependencies or config: ${listSome(strongTech, 5)}.`, {
        tab: "skills",
      });
    },
  },
  {
    id: "polyglot",
    mode: "toast",
    test: ({ stats }) => {
      if (stats.languages.length < 4) return null;
      return draft([`Shipped in ${stats.languages.length} languages. A polyglot with receipts.`], `Code in ${listNames(stats.languages.map((language) => language.name))}.`, { tab: "skills" });
    },
  },
  {
    id: "stars",
    mode: "toast",
    test: ({ report, ownNames }) => {
      const starred = report.repositories.filter((repo) => ownNames.has(repo.name)).sort((a, b) => b.stars - a.stars)[0];
      if (!starred || starred.stars < 10) return null;
      return draft([`${num(starred.stars)} stars on ${shortName(starred.name)}. Strangers like your code.`], `${pluralize(starred.stars, "star")} on ${starred.name}, an original project.`, { repos: [starred.name], tab: "projects" });
    },
  },
  {
    id: "best-day",
    mode: "toast",
    test: ({ stats }) => {
      if (!stats.bestDay || stats.bestDay.count < 15) return null;
      return draft(
        [`${num(stats.bestDay.count)} contributions on ${formatDay(stats.bestDay.date)}. Whatever you had that morning, have it again.`],
        `The busiest day of the last year: ${formatDay(stats.bestDay.date, true)}.`,
      );
    },
  },
  {
    id: "high-score",
    mode: "toast",
    test: ({ report }) => {
      if (report.score < 80) return null;
      return draft([`Score ${report.score}/100. Recruiters, form an orderly queue.`], `An overall score of ${report.score} out of 100.`);
    },
  },
];

/** Always true, so a mode is never empty. */
function fallback(context: Context, mode: RoastMode): Draft {
  const { own, report } = context;
  if (mode === "roast") {
    if (own.length === 0) return draft(["No original projects yet. Hard to roast an empty plate."], "No original repos that are mostly this developer's own work were found.", { tab: "projects" });
    return draft([`Score ${report.score}/100 and nothing obvious to roast. Annoying, honestly.`], `No roast rule fired for this profile: an overall score of ${report.score}.`);
  }
  if (own.length === 0) return draft(["You showed up. Every great profile started as an empty one."], "No original repos yet; the first one starts the story.", { tab: "projects" });
  const first = [...own].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.name.localeCompare(b.name))[0];
  return draft([`${shortName(first.name)}: built from scratch, by you. Every big project starts like this.`], `${first.name} is an original project you mostly wrote.`, {
    repos: [first.name],
    tab: "projects",
  });
}

function buildContext(report: RoastReport): Context {
  const username = report.profile.username;
  const own = ownOriginals(report).filter((project) => project.name.toLowerCase() !== username.toLowerCase());
  const ownNames = new Set(own.map((project) => project.name));
  const tech = report.technologies.filter((technology) => technology.category !== "language");
  const signals = new Map(report.scoring.categories.flatMap((category) => category.signals.map((signal) => [signal.id, signal] as const)));
  return {
    report,
    seed: `${username.toLowerCase()}|${report.meta.analyzedAt}`,
    own,
    ownNames,
    strongTech: tech.filter((technology) => technology.strength === "strong").map((technology) => technology.name),
    weakTech: tech.filter((technology) => technology.strength === "weak").map((technology) => technology.name),
    stats: wrappedStats(report),
    ownEvidence: (id) => [...new Set((signals.get(id)?.evidence ?? []).filter((item) => isLayered(id, item.detail)).map((item) => item.repo).filter((repo) => ownNames.has(repo)))],
  };
}

function finish(context: Context, id: string, mode: RoastMode, value: Draft): RoastLine {
  const { texts, ...rest } = value;
  return { id, mode, text: texts[hash(`${context.seed}|${id}`) % texts.length], ...rest, repos: rest.repos.slice(0, 3) };
}

/** Every line that applies to the report in this mode, best first; never empty. */
export function roastLines(report: RoastReport, mode: RoastMode): RoastLine[] {
  const context = buildContext(report);
  const lines = RULES.filter((rule) => rule.mode === mode).flatMap((rule) => {
    const value = rule.test(context);
    return value ? [finish(context, rule.id, mode, value)] : [];
  });
  return lines.length > 0 ? lines : [finish(context, `fallback-${mode}`, mode, fallback(context, mode))];
}

/** The line at a position, wrapping around ("Another one" steps the index). */
export function pickLine(lines: RoastLine[], index: number): RoastLine {
  const count = lines.length;
  return lines[((Math.trunc(index) % count) + count) % count];
}

/** Every variant of every rule, for the length test. */
export function allTexts(report: RoastReport): string[] {
  const context = buildContext(report);
  const drafts = [...RULES.map((rule) => rule.test(context)), fallback(context, "roast"), fallback(context, "toast")];
  return drafts.flatMap((value) => value?.texts ?? []);
}

/** Reads `?mode&n` from a share link: unknown modes become "roast", `n` is clamped to the lines that exist. */
export function lineFor(report: RoastReport, rawMode: unknown, rawN: unknown): { line: RoastLine; mode: RoastMode; n: number; total: number } {
  const mode: RoastMode = rawMode === "toast" ? "toast" : "roast";
  const lines = roastLines(report, mode);
  const parsed = Number.parseInt(typeof rawN === "string" ? rawN : "1", 10);
  const n = Number.isFinite(parsed) ? Math.min(lines.length, Math.max(1, parsed)) : 1;
  return { line: lines[n - 1], mode, n, total: lines.length };
}

/** The share page for one line; `n` is 1-based. */
export const roastPath = (username: string, mode: RoastMode, n: number) => `/report/${encodeURIComponent(username.toLowerCase())}/roast?mode=${mode}&n=${n}`;
/** The share image for one line. */
export const roastImagePath = (username: string, mode: RoastMode, n: number) => `/api/roast/${encodeURIComponent(username.toLowerCase())}?mode=${mode}&n=${n}`;

export const OPEN_ROAST_EVENT = "devpulse:open-roast";
export function openRoast(mode?: RoastMode): void {
  window.dispatchEvent(new CustomEvent(OPEN_ROAST_EVENT, { detail: { mode } }));
}
