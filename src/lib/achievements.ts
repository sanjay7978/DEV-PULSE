import { sortedLanguages } from "@/lib/languages";
import type { ProofClaim } from "@/lib/proof";
import type { AnalysisResult } from "@/lib/schemas";
import { formatDay, wrappedStats, type WrappedStats } from "@/lib/wrapped";

/**
 * Achievements: game-like badges, each earned from evidence in the code, the
 * same rule as the score. Pure and deterministic. Forks, tutorials and repos
 * mostly written by others never count, and README-only technologies never
 * count: only what manifests, configs, workflows, commits and the calendar
 * show. Four tiers, and the top ones are meant to be rare: Platinum is for
 * profiles that have been building seriously for years.
 */

export const ACHIEVEMENT_CATEGORIES = ["craft", "stack", "consistency", "impact"] as const;
export type AchievementCategory = (typeof ACHIEVEMENT_CATEGORIES)[number];
export const CATEGORY_LABELS: Record<AchievementCategory, string> = { craft: "Craft", stack: "Stack", consistency: "Consistency", impact: "Impact" };

export type Tier = 0 | 1 | 2 | 3 | 4;
export const MAX_TIER = 4;
export const TIER_NAMES = ["Locked", "Bronze", "Silver", "Gold", "Platinum"] as const;

export type AchievementIcon =
  | "flask"
  | "workflow"
  | "shield"
  | "gem"
  | "book"
  | "braces"
  | "scale"
  | "layers"
  | "stack"
  | "blocks"
  | "sparkles"
  | "languages"
  | "database"
  | "container"
  | "rocket"
  | "flame"
  | "calendar"
  | "sun"
  | "repeat"
  | "coffee"
  | "hourglass"
  | "chart"
  | "sprout"
  | "hammer"
  | "pickaxe"
  | "git"
  | "user"
  | "star"
  | "fork"
  | "users"
  | "trophy";

/** What the detail dialog lists: a repo (with an optional proof) or a plain fact. */
export interface AchievementEvidence {
  label: string;
  repo?: string;
  proof?: { repo: string; claim: ProofClaim } | { technology: string };
}

export type AchievementReport = Pick<
  AnalysisResult,
  "profile" | "score" | "scoring" | "technologies" | "languageShare" | "projects" | "activity" | "repoStats" | "repositories"
>;

/** Everything the measures need, computed once. */
interface Context {
  report: AchievementReport;
  wrapped: WrappedStats;
  /** Original repos that are mostly the developer's own commits. */
  originals: AchievementReport["projects"];
  /** Their names, for filtering signal evidence and repository stats. */
  own: Set<string>;
  strong: AchievementReport["technologies"];
}

type Thresholds = [number, number, number, number];

interface Definition {
  id: string;
  name: string;
  category: AchievementCategory;
  icon: AchievementIcon;
  /** What one unit of progress is, e.g. "repos with tests". */
  unit: string;
  description: string;
  /** Bronze, Silver, Gold, Platinum. */
  thresholds: Thresholds;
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

/** Own originals whose dependencies combine layers; the same signal also credits deep single-purpose codebases. */
export function isLayered(signalId: string, detail: string): boolean {
  return signalId !== "multi-layer" || detail.startsWith("Combines ");
}

/** Own original repos named in a score signal's evidence (the engine lists every repo that earned it). */
function signalRepos({ report, own }: Context, id: string): string[] {
  const signal = report.scoring.categories.flatMap((category) => category.signals).find((item) => item.id === id);
  return [...new Set((signal?.evidence ?? []).filter((item) => isLayered(id, item.detail)).map((item) => item.repo).filter((repo) => own.has(repo)))].sort();
}

const repoList = (names: string[], claim?: ProofClaim): AchievementEvidence[] =>
  names.slice(0, 15).map((name) => ({ label: name, repo: name, proof: claim ? { repo: name, claim } : undefined }));

/** Own original repos with at least one code-backed technology in `category` (or named `name`). */
function reposWith(ctx: Context, match: (technology: AchievementReport["technologies"][number]) => boolean): Array<{ repo: string; technology: string }> {
  const names = new Set(ctx.strong.filter(match).map((technology) => technology.name));
  return ctx.originals
    .map((project) => ({ repo: project.name, technology: project.technologies.find((name) => names.has(name)) }))
    .filter((item): item is { repo: string; technology: string } => Boolean(item.technology));
}

const techEvidence = (items: Array<{ repo: string; technology: string }>): AchievementEvidence[] =>
  items.slice(0, 15).map((item) => ({ label: `${item.repo} · ${item.technology}`, repo: item.repo, proof: { repo: item.repo, claim: { kind: "tech", name: item.technology } } }));

export const ACHIEVEMENTS: Definition[] = [
  // ---------- Craft ----------
  {
    id: "test-pilot",
    name: "Test Pilot",
    category: "craft",
    icon: "flask",
    unit: "repos with tests",
    description: "Original repos with an automated test suite (a test directory, test files or a real test script).",
    thresholds: [2, 5, 10, 15],
    measure: ({ originals }) => {
      const repos = originals.filter((project) => project.practices.tests).map((project) => project.name);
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
    thresholds: [2, 5, 10, 15],
    measure: ({ originals }) => {
      const repos = originals.filter((project) => project.practices.ci).map((project) => project.name);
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
    description: "Original repos with both tests and a CI workflow.",
    thresholds: [1, 3, 6, 10],
    measure: ({ originals }) => {
      const repos = originals.filter((project) => project.practices.tests && project.practices.ci).map((project) => project.name);
      return { value: repos.length, evidence: repoList(repos, { kind: "tests" }) };
    },
    next: (gap) => `Give ${plural(gap, "more original repo")} both tests and a CI workflow`,
  },
  {
    id: "production-grade",
    name: "Production Grade",
    category: "craft",
    icon: "gem",
    unit: "complete repos",
    description: "Original repos with everything: tests, CI, a README with setup and usage, and a license.",
    thresholds: [1, 2, 4, 6],
    measure: (ctx) => {
      const documented = new Set(signalRepos(ctx, "readme-depth"));
      const licensed = new Set(signalRepos(ctx, "license"));
      const repos = ctx.originals
        .filter((project) => project.practices.tests && project.practices.ci && documented.has(project.name) && licensed.has(project.name))
        .map((project) => project.name);
      return { value: repos.length, evidence: repoList(repos, { kind: "tests" }) };
    },
    next: (gap) => `Bring ${plural(gap, "more original repo")} up to tests + CI + a full README + a license`,
  },
  {
    id: "well-documented",
    name: "Well Documented",
    category: "craft",
    icon: "book",
    unit: "deep READMEs",
    description: "Original repos whose README has real structure: sections, setup and usage, examples.",
    thresholds: [2, 5, 10, 15],
    measure: (ctx) => {
      const repos = signalRepos(ctx, "readme-depth");
      return { value: repos.length, evidence: repoList(repos) };
    },
    next: (gap) => `Write a README with setup and usage for ${plural(gap, "more original repo")}`,
  },
  {
    id: "open-license",
    name: "Open License",
    category: "craft",
    icon: "scale",
    unit: "licensed repos",
    description: "Original repos with a recognised open-source license.",
    thresholds: [1, 3, 8, 12],
    measure: (ctx) => {
      const repos = signalRepos(ctx, "license");
      return { value: repos.length, evidence: repoList(repos) };
    },
    next: (gap) => `Add a LICENSE file to ${plural(gap, "more original repo")}`,
  },
  {
    id: "type-safe",
    name: "Type Safe",
    category: "craft",
    icon: "braces",
    unit: "TypeScript share",
    description: "TypeScript's share of all the code, by bytes.",
    thresholds: [20, 40, 60, 80],
    measure: ({ report }) => {
      const share = report.languageShare.TypeScript ?? 0;
      return { value: Math.round(share), evidence: share > 0 ? [{ label: `TypeScript is ${Math.round(share)}% of the code` }] : [] };
    },
    next: (_gap, target) => `Write more in TypeScript, to ${target}% of the code`,
    format: percent,
  },

  // ---------- Stack ----------
  {
    id: "stack-builder",
    name: "Stack Builder",
    category: "stack",
    icon: "layers",
    unit: "technologies in code",
    description: "Technologies found in manifests, configs or workflows. README mentions never count.",
    thresholds: [6, 12, 20, 30],
    measure: ({ strong }) => {
      const tools = strong.filter((technology) => technology.category !== "language");
      return { value: tools.length, evidence: tools.slice(0, 15).map((technology) => ({ label: technology.name, proof: { technology: technology.name } })) };
    },
    next: (gap) => `Use ${plural(gap, "more technology", "more technologies")} in real code`,
  },
  {
    id: "full-stack",
    name: "Full Stack",
    category: "stack",
    icon: "stack",
    unit: "areas",
    description: "Areas with code-backed technology: frontend, backend, database, DevOps, testing, AI.",
    thresholds: [3, 4, 5, 6],
    measure: ({ strong }) => {
      const names: Record<string, string> = { frontend: "Frontend", backend: "Backend", database: "Database", devops: "DevOps", testing: "Testing", ai: "AI / ML" };
      const areas = Object.keys(names).filter((area) => strong.some((technology) => technology.category === area));
      return {
        value: areas.length,
        evidence: areas.map((area) => ({ label: `${names[area]}: ${strong.filter((technology) => technology.category === area).map((technology) => technology.name).slice(0, 3).join(", ")}` })),
      };
    },
    next: (gap) => `Build with ${plural(gap, "more area")} of the stack`,
  },
  {
    id: "architect",
    name: "Architect",
    category: "stack",
    icon: "blocks",
    unit: "multi-layer apps",
    description: "Original repos that combine several layers (UI, API, database, auth, AI) in their dependencies.",
    thresholds: [1, 3, 6, 10],
    measure: (ctx) => {
      const repos = signalRepos(ctx, "multi-layer");
      return { value: repos.length, evidence: repoList(repos) };
    },
    next: (gap) => `Build ${plural(gap, "more app")} that combines an API, a database and a frontend`,
  },
  {
    id: "ai-builder",
    name: "AI Builder",
    category: "stack",
    icon: "sparkles",
    unit: "repos with AI",
    description: "Original repos with an AI or ML library in the code.",
    thresholds: [1, 3, 6, 10],
    measure: (ctx) => {
      const items = reposWith(ctx, (technology) => technology.category === "ai");
      return { value: items.length, evidence: techEvidence(items) };
    },
    next: (gap) => `Use an AI or ML library in ${plural(gap, "more original repo")}`,
  },
  {
    id: "data-keeper",
    name: "Data Keeper",
    category: "stack",
    icon: "database",
    unit: "repos with a database",
    description: "Original repos with a database or ORM in the code.",
    thresholds: [1, 3, 6, 10],
    measure: (ctx) => {
      const items = reposWith(ctx, (technology) => technology.category === "database");
      return { value: items.length, evidence: techEvidence(items) };
    },
    next: (gap) => `Use a database in ${plural(gap, "more original repo")}`,
  },
  {
    id: "containerized",
    name: "Containerized",
    category: "stack",
    icon: "container",
    unit: "repos with Docker",
    description: "Original repos with a Dockerfile, a compose file or an image build in CI.",
    thresholds: [1, 3, 6, 10],
    measure: (ctx) => {
      const items = reposWith(ctx, (technology) => technology.name === "Docker");
      return { value: items.length, evidence: techEvidence(items) };
    },
    next: (gap) => `Add a Dockerfile to ${plural(gap, "more original repo")}`,
  },
  {
    id: "polyglot",
    name: "Polyglot",
    category: "stack",
    icon: "languages",
    unit: "languages",
    description: "Programming languages with at least 5% of the code.",
    thresholds: [2, 3, 4, 6],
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
    unit: "live apps",
    description: "Original repos with a working homepage: deployed and reachable.",
    thresholds: [1, 3, 6, 10],
    measure: (ctx) => {
      const repos = signalRepos(ctx, "live-demo");
      return { value: repos.length, evidence: repoList(repos) };
    },
    next: (gap) => `Deploy ${plural(gap, "more original project")} and set its homepage URL`,
  },

  // ---------- Consistency ----------
  {
    id: "on-a-streak",
    name: "On a Streak",
    category: "consistency",
    icon: "flame",
    unit: "days in a row",
    description: "The longest run of days with contributions in the last year.",
    thresholds: [7, 21, 50, 100],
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
    thresholds: [50, 120, 200, 300],
    measure: ({ wrapped }) => ({ value: wrapped.activeDays, evidence: wrapped.activeDays > 0 ? [{ label: `${wrapped.activeDays} active days in the last year` }] : [] }),
    next: (gap) => `Contribute on ${plural(gap, "more day")} this year`,
  },
  {
    id: "every-week",
    name: "Every Week",
    category: "consistency",
    icon: "repeat",
    unit: "active weeks",
    description: "Weeks of the last 52 with at least one contribution.",
    thresholds: [20, 35, 45, 52],
    measure: ({ wrapped }) => {
      const weeks = new Set(wrapped.days.map((count, index) => (count > 0 ? Math.floor((wrapped.days.length - 1 - index) / 7) : -1)).filter((week) => week >= 0 && week < 52));
      return { value: weeks.size, evidence: weeks.size > 0 ? [{ label: `${weeks.size} of the last 52 weeks` }] : [] };
    },
    next: (gap) => `Contribute in ${plural(gap, "more week")} of the year`,
  },
  {
    id: "year-round",
    name: "Year-Round",
    category: "consistency",
    icon: "sun",
    unit: "active months",
    description: "Months of the last year with contributions.",
    thresholds: [6, 9, 11, 12],
    measure: ({ wrapped }) => {
      const months = wrapped.months.filter((month) => month.total > 0);
      return { value: Math.min(12, months.length), evidence: months.map((month) => ({ label: `${month.name} · ${month.total}` })) };
    },
    next: (gap) => `Contribute in ${plural(gap, "more month")} of the year`,
  },
  {
    id: "big-year",
    name: "Big Year",
    category: "consistency",
    icon: "chart",
    unit: "contributions",
    description: "Contributions in the last year: commits, pull requests, issues and reviews.",
    thresholds: [200, 500, 1000, 2000],
    measure: ({ wrapped }) => ({ value: wrapped.total, evidence: wrapped.total > 0 ? [{ label: `${wrapped.total} contributions in the last year` }] : [] }),
    next: (gap) => `Make ${plural(gap, "more contribution")} this year`,
  },
  {
    id: "weekend-warrior",
    name: "Weekend Warrior",
    category: "consistency",
    icon: "coffee",
    unit: "weekend contributions",
    description: "Contributions made on Saturdays and Sundays in the last year.",
    thresholds: [20, 75, 150, 300],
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
    thresholds: [3, 6, 12, 24],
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
  {
    id: "fresh-builds",
    name: "Fresh Builds",
    category: "consistency",
    icon: "sprout",
    unit: "new projects this year",
    description: "Original repos created in the last year.",
    thresholds: [2, 5, 10, 20],
    measure: ({ wrapped, own }) => {
      const repos = wrapped.newProjects.filter((project) => own.has(project.name)).map((project) => project.name);
      return { value: repos.length, evidence: repoList(repos) };
    },
    next: (gap) => `Start ${plural(gap, "more original project")} this year`,
  },

  // ---------- Impact ----------
  {
    id: "creator",
    name: "Creator",
    category: "impact",
    icon: "hammer",
    unit: "original repos",
    description: "Original repos that are mostly your own commits.",
    thresholds: [5, 15, 30, 50],
    measure: ({ originals }) => ({ value: originals.length, evidence: repoList(originals.map((project) => project.name)) }),
    next: (gap) => `Build ${plural(gap, "more original project")}`,
  },
  {
    id: "deep-work",
    name: "Deep Work",
    category: "impact",
    icon: "pickaxe",
    unit: "commits in one repo",
    description: "Commits in your busiest original repo.",
    thresholds: [100, 300, 700, 1500],
    measure: ({ originals }) => {
      const busiest = [...originals].sort((a, b) => (b.commits ?? 0) - (a.commits ?? 0) || a.name.localeCompare(b.name))[0];
      return { value: busiest?.commits ?? 0, evidence: busiest ? [{ label: `${busiest.name} · ${plural(busiest.commits ?? 0, "commit")}`, repo: busiest.name }] : [] };
    },
    next: (_gap, target) => `Grow one original project to ${target} commits`,
  },
  {
    id: "committed",
    name: "Committed",
    category: "impact",
    icon: "git",
    unit: "commits",
    description: "Commits across all your original repos.",
    thresholds: [200, 600, 1500, 4000],
    measure: ({ originals }) => {
      const total = originals.reduce((sum, project) => sum + (project.commits ?? 0), 0);
      return { value: total, evidence: total > 0 ? [{ label: `${total} commits across ${plural(originals.length, "original repo")}` }] : [] };
    },
    next: (gap) => `Make ${plural(gap, "more commit")} in your own projects`,
  },
  {
    id: "solo-author",
    name: "Solo Author",
    category: "impact",
    icon: "user",
    unit: "repos you wrote",
    description: "Original repos where you made at least 90% of the commits.",
    thresholds: [5, 12, 25, 40],
    measure: ({ originals }) => {
      const repos = originals.filter((project) => (project.authoredShare ?? 0) >= 0.9).map((project) => project.name);
      return { value: repos.length, evidence: repoList(repos) };
    },
    next: (gap) => `Write ${plural(gap, "more original project")} end to end`,
  },
  {
    id: "stargazer",
    name: "Stargazer",
    category: "impact",
    icon: "star",
    unit: "stars",
    description: "Stars on your original repos: other developers found them useful.",
    thresholds: [5, 25, 100, 500],
    measure: ({ report, own }) => {
      const repos = report.repositories.filter((repo) => own.has(repo.name) && repo.stars > 0).sort((a, b) => b.stars - a.stars);
      return { value: repos.reduce((sum, repo) => sum + repo.stars, 0), evidence: repos.slice(0, 10).map((repo) => ({ label: `${repo.name} · ${plural(repo.stars, "star")}`, repo: repo.name })) };
    },
    next: (gap) => `Earn ${plural(gap, "more star")} on your own projects`,
  },
  {
    id: "forked",
    name: "Built Upon",
    category: "impact",
    icon: "fork",
    unit: "forks",
    description: "Forks of your original repos: other developers built on your code.",
    thresholds: [2, 10, 40, 150],
    measure: ({ report, own }) => {
      const repos = report.repositories.filter((repo) => own.has(repo.name) && repo.forks > 0).sort((a, b) => b.forks - a.forks);
      return { value: repos.reduce((sum, repo) => sum + repo.forks, 0), evidence: repos.slice(0, 10).map((repo) => ({ label: `${repo.name} · ${plural(repo.forks, "fork")}`, repo: repo.name })) };
    },
    next: (gap) => `Get ${plural(gap, "more fork")} of your own projects`,
  },
  {
    id: "followed",
    name: "Followed",
    category: "impact",
    icon: "users",
    unit: "followers",
    description: "GitHub followers.",
    thresholds: [10, 50, 200, 1000],
    measure: ({ report }) => ({ value: report.profile.followers, evidence: report.profile.followers > 0 ? [{ label: `${plural(report.profile.followers, "follower")} on GitHub` }] : [] }),
    next: (gap) => `Gain ${plural(gap, "more follower")}`,
  },
  {
    id: "proven",
    name: "Proven",
    category: "impact",
    icon: "trophy",
    unit: "score",
    description: "The deterministic DevPulse score.",
    thresholds: [60, 75, 85, 95],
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
  thresholds: Thresholds;
  tier: Tier;
  value: number;
  /** The value shown on the badge ("67%", "12"). */
  display: string;
  /** The next tier's threshold, or null at Platinum. */
  next: number | null;
  /** The next threshold, formatted like `display`. */
  nextDisplay: string | null;
  /** 0–1 progress from the current tier's threshold to the next one. */
  progress: number;
  /** What to do to reach the next tier, or null at Platinum. */
  nextStep: string | null;
  evidence: AchievementEvidence[];
}

export function tierFor(value: number, thresholds: Thresholds): Tier {
  let tier: Tier = 0;
  thresholds.forEach((threshold, index) => {
    if (value >= threshold) tier = (index + 1) as Tier;
  });
  return tier;
}

function context(report: AchievementReport): Context {
  const originals = report.projects.filter((project) => project.classification === "original" && (project.authoredShare ?? 1) >= OWN_SHARE);
  return {
    report,
    wrapped: wrappedStats(report),
    originals,
    own: new Set(originals.map((project) => project.name)),
    strong: report.technologies.filter((technology) => technology.strength === "strong"),
  };
}

export function achievements(report: AchievementReport): AchievementResult[] {
  const ctx = context(report);
  return ACHIEVEMENTS.map((definition) => {
    const { value, evidence } = definition.measure(ctx);
    const tier = tierFor(value, definition.thresholds);
    const next: number | null = tier === MAX_TIER ? null : definition.thresholds[tier];
    const floor = tier === 0 ? 0 : definition.thresholds[tier - 1];
    const format = definition.format ?? ((number: number) => number.toLocaleString("en-US"));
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

/** Point bands for level titles; the maximum is 4 points per badge. */
const LEVELS: Array<[number, string]> = [
  [0, "Newcomer"],
  [10, "Apprentice"],
  [25, "Builder"],
  [45, "Craftsperson"],
  [65, "Expert"],
  [85, "Master"],
  [105, "Legend"],
];

export interface AchievementSummary {
  points: number;
  maxPoints: number;
  unlocked: number;
  total: number;
  tiers: { bronze: number; silver: number; gold: number; platinum: number };
  level: string;
  /** The next level's title and the points it needs, or null at Legend. */
  nextLevel: { title: string; points: number } | null;
}

export function achievementSummary(results: AchievementResult[]): AchievementSummary {
  const points = results.reduce((sum, result) => sum + result.tier, 0);
  const levelIndex = LEVELS.findLastIndex(([min]) => points >= min);
  const upcoming = LEVELS[levelIndex + 1];
  return {
    points,
    maxPoints: results.length * MAX_TIER,
    unlocked: results.filter((result) => result.tier > 0).length,
    total: results.length,
    tiers: {
      bronze: results.filter((result) => result.tier === 1).length,
      silver: results.filter((result) => result.tier === 2).length,
      gold: results.filter((result) => result.tier === 3).length,
      platinum: results.filter((result) => result.tier === 4).length,
    },
    level: LEVELS[levelIndex][1],
    nextLevel: upcoming ? { title: upcoming[1], points: upcoming[0] } : null,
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
