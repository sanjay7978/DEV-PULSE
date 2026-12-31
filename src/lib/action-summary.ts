import type { EngineResult, PartialRead } from "@/engine";
import type { FixPlan } from "@/engine/fix-plan";
import { fixLink, fixTitle } from "@/lib/fix-plan";
import { partialNote } from "@/lib/partial-score";
import { githubUsernameSchema, type ScoreSnapshot } from "@/lib/schemas";
import { changeHeadline, explainChange, snapshotSignals } from "@/lib/score-explain";
import { SITE_URL } from "@/lib/site-url";

/**
 * The words of the GitHub Action (action.yml, action/index.ts): inputs, the
 * snapshot kept between runs, and the job summary. Pure, so it is tested
 * without a runner.
 */

export interface ActionInputs {
  username: string;
  minScore: number | null;
}

/** Throws a message for the person who wrote the workflow. */
export function parseInputs(env: Record<string, string | undefined>): ActionInputs {
  const username = githubUsernameSchema.safeParse(env.DEVPULSE_USERNAME ?? "");
  if (!username.success) throw new Error("The username input is not a valid GitHub username.");
  const raw = (env.DEVPULSE_MIN_SCORE ?? "").trim();
  if (raw && (!/^\d{1,3}$/.test(raw) || Number(raw) > 100)) throw new Error("The min-score input must be a whole number from 0 to 100.");
  return { username: username.data, minScore: raw ? Number(raw) : null };
}

export function actionSnapshot(engine: EngineResult, now: Date): ScoreSnapshot {
  return {
    analyzedAt: now.toISOString(),
    scoringVersion: engine.version,
    score: engine.score,
    categories: Object.fromEntries(engine.categories.map((category) => [category.id, category.score])),
    technologies: engine.technologies.filter((technology) => technology.strength === "strong").map((technology) => technology.name),
    originalRepos: engine.repoStats.original,
    signals: snapshotSignals({ scoring: { version: engine.version, categories: engine.categories } }),
  };
}

/** Below the bar for certain: a partial read passes when a complete one could reach it. */
export function belowMinimum(score: number, partial: PartialRead | null, minScore: number | null): boolean {
  if (minScore === null) return false;
  if (partial?.openEnded) return false;
  return Math.max(score, partial?.high ?? 0) < minScore;
}

/** Names and reasons come from GitHub data, so they must not become markup. */
export function escapeMarkdown(text: string): string {
  return text.replace(/\s+/g, " ").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/([\\`*_{}[\]()#|!~])/g, "\\$1");
}

const signed = (value: number) => (value > 0 ? `+${value}` : value < 0 ? `−${Math.abs(value)}` : "0");

export interface SummaryInput {
  username: string;
  /** The repository the workflow runs in, as "owner/name". */
  repository: string | null;
  engine: EngineResult;
  plan: FixPlan;
  partial: PartialRead | null;
  previous: ScoreSnapshot | null;
  latest: ScoreSnapshot;
}

/** Points since the last run; null when the two can't be compared. */
export function changeSince(previous: ScoreSnapshot | null, latest: ScoreSnapshot): number | null {
  return previous && previous.scoringVersion === latest.scoringVersion ? latest.score - previous.score : null;
}

function changeLine({ previous, latest, partial }: SummaryInput): string {
  if (partial) return escapeMarkdown(`${partialNote(partial)} This run isn't compared with the last one.`);
  if (!previous) return "First run. The next one will show what changed.";
  const day = previous.analyzedAt.slice(0, 10);
  const change = explainChange(previous, latest);
  if (!change) return `The scoring rules changed since the last run (${escapeMarkdown(day)}), so the two scores can't be compared.`;
  return `**${escapeMarkdown(changeHeadline(change))}** (last run: ${escapeMarkdown(day)})`;
}

function repositorySection({ repository, username, engine }: SummaryInput): string[] {
  const [owner, name] = repository?.split("/") ?? [];
  if (!name || owner.toLowerCase() !== username.toLowerCase()) return [];
  const assessment = engine.repos.find((repo) => repo.name === name);
  const project = engine.projects.find((repo) => repo.name === name);
  const lines = ["", `### This repository: ${escapeMarkdown(name)}`, ""];
  if (!assessment || !project) return [...lines, "Not read. Private repositories are never scored, and only the most relevant public ones are opened."];
  const reasons = assessment.reasons.map(escapeMarkdown).join("; ");
  return [
    ...lines,
    `- Counts at **${Math.round(assessment.weight * 100)}%**${reasons ? `: ${reasons}` : ""}`,
    `- Tests: ${project.practices.tests ? "counted" : "not counted"}`,
    `- CI: ${project.practices.ci ? "counted" : "not counted (it needs a recent passing run on the default branch)"}`,
    `- Technologies backed by code: ${project.technologies.length > 0 ? project.technologies.map(escapeMarkdown).join(", ") : "none found"}`,
  ];
}

export function renderSummary(input: SummaryInput): string {
  const { username, engine, plan, partial, previous, latest } = input;
  const comparable = !partial && changeSince(previous, latest) !== null;
  const rows = engine.categories.map((category) => {
    const before = comparable ? previous?.categories[category.id] : undefined;
    const change = before === undefined ? "" : ` ${signed(category.score - before)} |`;
    return `| ${escapeMarkdown(category.label)} | ${category.score} / ${category.max} |${comparable ? change || " |" : ""}`;
  });
  const steps = plan.steps.slice(0, 3).map((step) => `1. [${escapeMarkdown(fixTitle(step))}](${fixLink(step).href.replace(/\(/g, "%28").replace(/\)/g, "%29")}): **+${step.gain}**, about ${step.effortMinutes} min`);
  return [
    `## DevPulse: ${engine.score} / 100 for @${escapeMarkdown(username)}`,
    "",
    changeLine(input),
    "",
    `| Category | Points |${comparable ? " Change |" : ""}`,
    `| :--- | ---: |${comparable ? " ---: |" : ""}`,
    ...rows,
    ...repositorySection(input),
    ...(steps.length > 0 ? ["", "### Next fixes", "", "Each gain was measured by re-running the engine with the change applied.", "", ...steps] : []),
    "",
    `<sub>Scoring ${escapeMarkdown(engine.version)}, read from public code, with no AI. Private work isn't seen, so don't use the score as the only basis for a hiring decision. [How it works](${SITE_URL}/trust)</sub>`,
    "",
  ].join("\n");
}
