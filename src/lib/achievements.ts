import { sortedLanguages } from "@/lib/languages";
import type { ProofClaim } from "@/lib/proof";
import type { AnalysisResult } from "@/lib/schemas";
import { formatDay, wrappedStats, type WrappedStats } from "@/lib/wrapped";

/**
 * Achievements: game-like badges, each earned from evidence in the code, the
 * same rule as the score. Pure and deterministic. Forks, tutorials and repos
 * mostly written by others never count, and README-only technologies never
 * count: only what manifests, configs, workflows and commits show.
 */

export const ACHIEVEMENT_CATEGORIES = ["craft", "stack", "consistency", "impact"] as const;
export type AchievementCategory = (typeof ACHIEVEMENT_CATEGORIES)[number];
export const CATEGORY_LABELS: Record<AchievementCategory, string> = { craft: "Craft", stack: "Stack", consistency: "Consistency", impact: "Impact" };

export type Tier = 0 | 1 | 2 | 3;
export const TIER_NAMES = ["Locked", "Bronze", "Silver", "Gold"] as const;

export type AchievementIcon =
  | "flask"
  | "workflow"
  | "shield"
  | "book"
  | "braces"
  | "scale"
  | "layers"
  | "stack"
  | "sparkles"
  | "languages"
  | "rocket"
  | "flame"
  | "calendar"
  | "sun"
  | "coffee"
  | "hourglass"
  | "hammer"
  | "pickaxe"
  | "user"
  | "trophy";

/** What the popover lists: a repo (with an optional proof) or a plain fact. */
export interface AchievementEvidence {
  label: string;
  repo?: string;
  proof?: { repo: string; claim: ProofClaim } | { technology: string };
}

export type AchievementReport = Pick<
  AnalysisResult,
  "profile" | "score" | "scoring" | "technologies" | "languageShare" | "projects" | "activity" | "repoStats"
>;

/** Everything the measures need, computed once. */
interface Context {
  report: AchievementReport;
  wrapped: WrappedStats;
  /** Original repos that are mostly the developer's own commits. */
  originals: AchievementReport["projects"];
  strong: AchievementReport["technologies"];
}

interface Definition {
  id: string;
  name: string;
  category: AchievementCategory;
  icon: AchievementIcon;
  /** What one unit of progress is, e.g. "repos with tests". */
  unit: string;
  description: string;
  thresholds: [number, number, number];
  measure: (context: Context) => { value: number; evidence: AchievementEvidence[] };
  /** How to reach `target` from `value`. */
  next: (gap: number, target: number) => string;
  /** Formats a value for display (defaults to the number). */
  format?: (value: number) => string;
}

/** Original repos (not forks, tutorials or empty) where the developer wrote at least this share of the commits. */
export const OWN_SHARE = 0.75;

const DAY_MS = 86_400_000;
const plural = (count: number, word: string, many = `${word}s`) => `${count} ${count === 1 ? word : many}`;
const percent = (value: number) => `${Math.round(value)}%`;

function signalShare(report: AchievementReport, ids: string[]): number {
  const signals = report.scoring.categories.flatMap((category) => category.signals).filter((signal) => ids.includes(signal.id));
  const max = signals.reduce((sum, signal) => sum + signal.maxPoints, 0);
  return max > 0 ? (signals.reduce((sum, signal) => sum + signal.points, 0) / max) * 100 : 0;
}

function signalEvidence(report: AchievementReport, ids: string[]): AchievementEvidence[] {
  const seen = new Set<string>();
  return report.scoring.categories
    .flatMap((category) => category.signals)
    .filter((signal) => ids.includes(signal.id))
    .flatMap((signal) => signal.evidence)
    .filter((item) => (seen.has(item.repo + item.detail) ? false : (seen.add(item.repo + item.detail), true)))
    .slice(0, 8)
    .map((item) => ({ label: item.detail, repo: item.repo }));
}

const repoList = (projects: AchievementReport["projects"], claim?: ProofClaim): AchievementEvidence[] =>
  projects.map((project) => ({ label: project.name, repo: project.name, proof: claim ? { repo: project.name, claim } : undefined }));

export const ACHIEVEMENTS: Definition[] = [
  // Craft.
  {
    id: "test-pilot",
    name: "Test Pilot",
    category: "craft",
    icon: "flask",
    unit: "repos with tests",
    description: "Original repos with an automated test suite.",
    thresholds: [1, 3, 5],
    measure: ({ originals }) => {
      const repos = originals.filter((project) => project.practices.tests);
      return { value: repos.length, evidence: repoList(repos, { kind: "tests" }) };
    },
    next: (gap) => `Add tests to ${plural(gap, "more original repo")}`,
  },
  {
    id: "pipeline-keeper",
    name: "Pipeline Keeper",
    category: "craft",
    icon: "workflow",
    unit: "repos with CI",
    description: "Original repos with a CI workflow that runs something.",
    thresholds: [1, 3, 5],
    measure: ({ originals }) => {
      const repos = originals.filter((project) => project.practices.ci);
      return { value: repos.length, evidence: repoList(repos, { kind: "ci" }) };
    },
    next: (gap) => `Add a CI workflow to ${plural(gap, "more original repo")}`,
  },
  {
    id: "battle-tested",
    name: "Battle Tested",
    category: "craft",
    icon: "shield",
    unit: "repos with tests and CI",
    description: "Original repos with both tests and CI.",
    thresholds: [1, 2, 4],
    measure: ({ originals }) => {
      const repos = originals.filter((project) => project.practices.tests && project.practices.ci);
      return { value: repos.length, evidence: repoList(repos, { kind: "tests" }) };
    },
    next: (gap) => `Give ${plural(gap, "more original repo")} both tests and a CI workflow`,
  },
  {
    id: "well-documented",
    name: "Well Documented",
    category: "craft",
    icon: "book",
    unit: "README points",
    description: "How much of the README signals the score awards: coverage and depth.",
    thresholds: [34, 67, 100],
    measure: ({ report }) => ({ value: Math.round(signalShare(report, ["readme-coverage", "readme-depth"])), evidence: signalEvidence(report, ["readme-coverage", "readme-depth"]) }),
    next: () => "Write READMEs with setup and usage sections for more original repos",
    format: percent,
  },
  {
    id: "type-safe",
    name: "Type Safe",
    category: "craft",
    icon: "braces",
    unit: "TypeScript share",
    description: "TypeScript's share of the code, by bytes.",
    thresholds: [10, 30, 50],
    measure: ({ report }) => {
      const share = report.languageShare.TypeScript ?? 0;
      return { value: Math.round(share), evidence: share > 0 ? [{ label: `TypeScript is ${Math.round(share)}% of the code` }] : [] };
    },
    next: (_gap, target) => `Write more in TypeScript, to ${target}% of the code`,
    format: percent,
  },
  {
    id: "open-license",
    name: "Open License",
    category: "craft",
    icon: "scale",
    unit: "license points",
    description: "How much of the license signal the score awards.",
    thresholds: [34, 67, 100],
    measure: ({ report }) => ({ value: Math.round(signalShare(report, ["license"])), evidence: signalEvidence(report, ["license"]) }),
    next: () => "Add a LICENSE file to more original repos",
    format: percent,
  },

  // Stack.
  {
    id: "stack-builder",
    name: "Stack Builder",
    category: "stack",
    icon: "layers",
    unit: "technologies in code",
    description: "Technologies found in manifests, configs or workflows (README mentions don't count).",
    thresholds: [5, 10, 15],
    measure: ({ strong }) => {
      const tools = strong.filter((technology) => technology.category !== "language");
      return { value: tools.length, evidence: tools.map((technology) => ({ label: technology.name, proof: { technology: technology.name } })) };
    },
    next: (gap) => `Use ${plural(gap, "more technology", "more technologies")} in real code`,
  },
  {
    id: "full-stack",
    name: "Full Stack",
    category: "stack",
    icon: "stack",
    unit: "areas",
    description: "Areas with code-backed technology: frontend, backend, database, DevOps.",
    thresholds: [2, 3, 4],
    measure: ({ strong }) => {
      const areas = (["frontend", "backend", "database", "devops"] as const).filter((area) => strong.some((technology) => technology.category === area));
      const names: Record<string, string> = { frontend: "Frontend", backend: "Backend", database: "Database", devops: "DevOps" };
      return {
        value: areas.length,
        evidence: areas.map((area) => ({ label: `${names[area]}: ${strong.filter((technology) => technology.category === area).map((technology) => technology.name).slice(0, 3).join(", ")}` })),
      };
    },
    next: (gap) => `Build with ${plural(gap, "more area")} of the stack (frontend, backend, database, DevOps)`,
  },
  {
    id: "ai-builder",
    name: "AI Builder",
    category: "stack",
    icon: "sparkles",
    unit: "repos with AI",
    description: "Original repos with an AI or ML library in the code.",
    thresholds: [1, 2, 4],
    measure: ({ originals, strong }) => {
      const ai = new Set(strong.filter((technology) => technology.category === "ai").map((technology) => technology.name));
      const repos = originals.filter((project) => project.technologies.some((name) => ai.has(name)));
      return {
        value: repos.length,
        evidence: repos.map((project) => {
          const name = project.technologies.find((technology) => ai.has(technology))!;
          return { label: `${project.name} · ${name}`, repo: project.name, proof: { repo: project.name, claim: { kind: "tech" as const, name } } };
        }),
      };
    },
    next: (gap) => `Use an AI or ML library in ${plural(gap, "more original repo")}`,
  },
  {
    id: "polyglot",
    name: "Polyglot",
    category: "stack",
    icon: "languages",
    unit: "languages",
    description: "Programming languages with at least 5% of the code.",
    thresholds: [2, 3, 5],
    measure: ({ report }) => {
      const programming = new Set(report.technologies.filter((technology) => technology.category === "language").map((technology) => technology.name));
      const languages = sortedLanguages(report.languageShare).filter(([name, share]) => programming.has(name) && share >= 5);
      return { value: languages.length, evidence: languages.map(([name, share]) => ({ label: `${name} · ${Math.round(share)}%` })) };
    },
    next: (gap) => `Write a real share of code in ${plural(gap, "more language")}`,
  },
  {
    id: "live",
    name: "Live in Production",
    category: "stack",
    icon: "rocket",
    unit: "live demo points",
    description: "How much of the live-demo signal the score awards: repos with a working homepage.",
    thresholds: [34, 67, 100],
    measure: ({ report }) => ({ value: Math.round(signalShare(report, ["live-demo"])), evidence: signalEvidence(report, ["live-demo"]) }),
    next: () => "Deploy more original projects and set their homepage URL",
    format: percent,
  },

  // Consistency.
  {
    id: "on-a-streak",
    name: "On a Streak",
    category: "consistency",
    icon: "flame",
    unit: "days in a row",
    description: "The longest run of days with contributions in the last year.",
    thresholds: [7, 14, 30],
    measure: ({ wrapped }) => {
      const streak = wrapped.longestStreak;
      return { value: streak?.length ?? 0, evidence: streak ? [{ label: `${formatDay(streak.start, true)} – ${formatDay(streak.end, true)}` }] : [] };
    },
    next: (_gap, target) => `Contribute ${target} days in a row`,
  },
  {
    id: "showing-up",
    name: "Showing Up",
    category: "consistency",
    icon: "calendar",
    unit: "active days",
    description: "Days with at least one contribution in the last year.",
    thresholds: [30, 100, 200],
    measure: ({ wrapped }) => ({ value: wrapped.activeDays, evidence: wrapped.activeDays > 0 ? [{ label: `${wrapped.activeDays} active days, ${wrapped.total} contributions` }] : [] }),
    next: (gap) => `Contribute on ${plural(gap, "more day")} this year`,
  },
  {
    id: "year-round",
    name: "Year-Round",
    category: "consistency",
    icon: "sun",
    unit: "active months",
    description: "Months of the last year with contributions.",
    thresholds: [4, 8, 12],
    measure: ({ wrapped }) => {
      const months = wrapped.months.filter((month) => month.total > 0);
      return { value: Math.min(12, months.length), evidence: months.map((month) => ({ label: `${month.name} · ${month.total}` })) };
    },
    next: (gap) => `Contribute in ${plural(gap, "more month")} of the year`,
  },
  {
    id: "weekend-warrior",
    name: "Weekend Warrior",
    category: "consistency",
    icon: "coffee",
    unit: "weekend contributions",
    description: "Contributions made on Saturdays and Sundays in the last year.",
    thresholds: [10, 40, 100],
    measure: ({ wrapped }) => {
      const weekend = wrapped.weekdays[5] + wrapped.weekdays[6];
      return { value: weekend, evidence: weekend > 0 ? [{ label: `${wrapped.weekdays[5]} on Saturdays, ${wrapped.weekdays[6]} on Sundays` }] : [] };
    },
    next: (gap) => `Make ${plural(gap, "more weekend contribution")}`,
  },
  {
    id: "long-haul",
    name: "Long Haul",
    category: "consistency",
    icon: "hourglass",
    unit: "months on one project",
    description: "The longest time between an original repo's creation and its last push.",
    thresholds: [3, 6, 12],
    measure: ({ originals }) => {
      const spans = originals
        .filter((project) => project.pushedAt)
        .map((project) => ({ project, months: Math.floor((Date.parse(project.pushedAt!) - Date.parse(project.createdAt)) / (30 * DAY_MS)) }))
        .sort((a, b) => b.months - a.months || a.project.name.localeCompare(b.project.name));
      const best = spans[0];
      return { value: Math.max(0, best?.months ?? 0), evidence: best && best.months > 0 ? [{ label: `${best.project.name} · ${plural(best.months, "month")}`, repo: best.project.name }] : [] };
    },
    next: (_gap, target) => `Keep one original project going for ${target} months`,
  },

  // Impact.
  {
    id: "creator",
    name: "Creator",
    category: "impact",
    icon: "hammer",
    unit: "original repos",
    description: "Original repos that are mostly your own commits.",
    thresholds: [3, 10, 20],
    measure: ({ originals }) => ({ value: originals.length, evidence: repoList(originals.slice(0, 12)) }),
    next: (gap) => `Build ${plural(gap, "more original project")}`,
  },
  {
    id: "deep-work",
    name: "Deep Work",
    category: "impact",
    icon: "pickaxe",
    unit: "commits in one repo",
    description: "Commits in your busiest original repo.",
    thresholds: [50, 150, 300],
    measure: ({ originals }) => {
      const busiest = [...originals].sort((a, b) => (b.commits ?? 0) - (a.commits ?? 0) || a.name.localeCompare(b.name))[0];
      return { value: busiest?.commits ?? 0, evidence: busiest ? [{ label: `${busiest.name} · ${plural(busiest.commits ?? 0, "commit")}`, repo: busiest.name }] : [] };
    },
    next: (_gap, target) => `Grow one original project to ${target} commits`,
  },
  {
    id: "solo-author",
    name: "Solo Author",
    category: "impact",
    icon: "user",
    unit: "repos you wrote",
    description: "Original repos where you made at least 90% of the commits.",
    thresholds: [3, 8, 15],
    measure: ({ originals }) => {
      const repos = originals.filter((project) => (project.authoredShare ?? 0) >= 0.9);
      return { value: repos.length, evidence: repoList(repos.slice(0, 12)) };
    },
    next: (gap) => `Write ${plural(gap, "more original project")} end to end`,
  },
  {
    id: "proven",
    name: "Proven",
    category: "impact",
    icon: "trophy",
    unit: "score",
    description: "The deterministic DevPulse score.",
    thresholds: [50, 75, 90],
    measure: ({ report }) => ({ value: report.score, evidence: [{ label: `Score ${report.score} / 100` }] }),
    next: (_gap, target) => `Raise the score to ${target}`,
  },
];

export interface AchievementResult {
  id: string;
  name: string;
  category: AchievementCategory;
  icon: AchievementIcon;
  description: string;
  unit: string;
  thresholds: [number, number, number];
  tier: Tier;
  value: number;
  /** The value shown on the badge ("67%", "12"). */
  display: string;
  /** The next tier's threshold, or null at Gold. */
  next: number | null;
  /** The next threshold, formatted like `display`. */
  nextDisplay: string | null;
  /** 0–1 progress from the current tier's threshold to the next one. */
  progress: number;
  /** What to do to reach the next tier, or null at Gold. */
  nextStep: string | null;
  evidence: AchievementEvidence[];
}

export function tierFor(value: number, thresholds: [number, number, number]): Tier {
  if (value >= thresholds[2]) return 3;
  if (value >= thresholds[1]) return 2;
  if (value >= thresholds[0]) return 1;
  return 0;
}

function context(report: AchievementReport): Context {
  return {
    report,
    wrapped: wrappedStats(report),
    originals: report.projects.filter((project) => project.classification === "original" && (project.authoredShare ?? 1) >= OWN_SHARE),
    strong: report.technologies.filter((technology) => technology.strength === "strong"),
  };
}

export function achievements(report: AchievementReport): AchievementResult[] {
  const ctx = context(report);
  return ACHIEVEMENTS.map((definition) => {
    const { value, evidence } = definition.measure(ctx);
    const tier = tierFor(value, definition.thresholds);
    const next: number | null = tier === 3 ? null : definition.thresholds[tier as 0 | 1 | 2];
    const floor = tier === 0 ? 0 : definition.thresholds[(tier - 1) as 0 | 1 | 2];
    const format = definition.format ?? ((number: number) => String(number));
    return {
      id: definition.id,
      name: definition.name,
      category: definition.category,
      icon: definition.icon,
      description: definition.description,
      unit: definition.unit,
      thresholds: definition.thresholds,
      tier,
      value,
      display: format(value),
      next,
      nextDisplay: next === null ? null : format(next),
      progress: next === null ? 1 : Math.max(0, Math.min(1, (value - floor) / (next - floor))),
      nextStep: next === null ? null : `${definition.next(Math.max(1, Math.ceil(next - value)), next)} to reach ${TIER_NAMES[tier + 1]}.`,
      evidence,
    };
  });
}

const LEVELS: Array<[number, string]> = [
  [0, "Newcomer"],
  [6, "Apprentice"],
  [15, "Builder"],
  [25, "Craftsperson"],
  [36, "Expert"],
  [48, "Master"],
  [58, "Legend"],
];

export interface AchievementSummary {
  points: number;
  maxPoints: number;
  unlocked: number;
  total: number;
  tiers: { bronze: number; silver: number; gold: number };
  level: string;
}

export function achievementSummary(results: AchievementResult[]): AchievementSummary {
  const points = results.reduce((sum, result) => sum + result.tier, 0);
  return {
    points,
    maxPoints: results.length * 3,
    unlocked: results.filter((result) => result.tier > 0).length,
    total: results.length,
    tiers: {
      bronze: results.filter((result) => result.tier === 1).length,
      silver: results.filter((result) => result.tier === 2).length,
      gold: results.filter((result) => result.tier === 3).length,
    },
    level: [...LEVELS].reverse().find(([min]) => points >= min)![1],
  };
}

/** Earned tiers as "id:tier" keys, every tier up to the current one. */
export function earnedKeys(results: AchievementResult[]): string[] {
  return results.flatMap((result) => Array.from({ length: result.tier }, (_, index) => `${result.id}:${index + 1}`));
}

/** Tiers earned now that weren't in `seen`, in the order they should unlock (lowest tier first). */
export function newlyUnlocked(seen: Iterable<string>, results: AchievementResult[]): string[] {
  const known = new Set(seen);
  return earnedKeys(results)
    .filter((key) => !known.has(key))
    .sort((a, b) => Number(a.split(":")[1]) - Number(b.split(":")[1]));
}
