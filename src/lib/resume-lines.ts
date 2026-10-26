import { findUngroundedTechnologies } from "@/engine";
import { authorshipFor } from "@/lib/resume-check";
import type { AnalysisResult, LineFact, ProjectCheck, ResumeCheckResult, ResumeLine } from "@/lib/schemas";

/**
 * Suggested resume lines, built only from what the GitHub report proves.
 * Pure: the facts per repo, the templates, and the check every AI-written
 * line must pass (technologies, numbers, and authorship wording must match
 * the facts). The AI call itself lives in src/services/ai/resume-lines.ts.
 */

type Project = AnalysisResult["projects"][number];
type Authorship = NonNullable<ProjectCheck["authorship"]>["status"];

export const MAX_LINE_WORDS = 30;
const MIN_LINE_WORDS = 4;
const MAX_UNLISTED = 3;
const MAX_CANDIDATES = 8;
/** Unlisted repos need at least this many commits to be worth suggesting. */
const MIN_UNLISTED_COMMITS = 5;
/** Below this, a commit count doesn't help a resume line, so it isn't offered as a fact. */
const MIN_COMMITS_FACT = 15;
const MAX_TECH_FACTS = 6;

export interface LineCandidate {
  kind: ResumeLine["kind"];
  /** The name to use in the line: the resume's name for the project, or a readable repo name. */
  project: string;
  /** The resume's own summary, when the project is on the resume (untrusted text). */
  original: string | null;
  repo: Project;
  authorship: Authorship;
  facts: LineFact[];
}

/** "kernel-log-root-cause-analyzer" → "Kernel Log Root Cause Analyzer"; names with capitals are kept. */
export function readableRepoName(name: string): string {
  if (/[A-Z]/.test(name)) return name.replace(/[-_]+/g, " ").trim();
  return name
    .split(/[-_]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

/**
 * The verified facts about one repo worth putting in a resume line, with
 * short ids ("f1", "f2", …) the AI cites. Years are left out: the resume
 * check already compares dates, and they make lines read like logs.
 */
export function projectLineFacts(project: Project, report: AnalysisResult): LineFact[] {
  const facts: Omit<LineFact, "id">[] = [];
  const languages = report.technologies
    .filter((technology) => technology.category === "language" && technology.strength === "strong" && technology.repos.includes(project.name))
    .map((technology) => technology.name);
  for (const language of languages.slice(0, 2)) facts.push({ kind: "language", text: language });
  for (const technology of project.technologies.slice(0, MAX_TECH_FACTS)) facts.push({ kind: "technology", text: technology });
  if (project.practices.tests) facts.push({ kind: "tests", text: "Automated tests" });
  if (project.practices.ci) facts.push({ kind: "ci", text: "Continuous integration (CI)" });
  if (project.commits !== null && project.commits >= MIN_COMMITS_FACT) {
    const share = project.authoredShare === null ? "" : `, ${Math.round(project.authoredShare * 100)}% theirs`;
    facts.push({ kind: "commits", text: `${project.commits} commits${share}` });
  }
  return facts.map((fact, index) => ({ id: `f${index + 1}`, ...fact }));
}

const OWN_WORK: readonly Authorship[] = ["mostly-theirs", "too-few-commits", "unknown"];
const TEAM_WORK: readonly Authorship[] = ["team", "mostly-others"];

/**
 * Projects worth a line: resume projects matched to a repo (not forks or
 * tutorials) with at least one verified fact, then up to 3 strong repos the
 * resume leaves out (mostly their own commits, at least 5 of them, with code
 * evidence).
 */
export function candidateProjects(check: ResumeCheckResult, report: AnalysisResult): LineCandidate[] {
  const byName = new Map(report.projects.map((project) => [project.name, project]));
  const candidate = (kind: LineCandidate["kind"], project: string, original: string | null, repo: Project): LineCandidate => ({
    kind,
    project,
    original,
    repo,
    authorship: authorshipFor(repo).status,
    facts: projectLineFacts(repo, report),
  });

  const listed: LineCandidate[] = [];
  for (const item of check.projects) {
    const repo = item.match ? byName.get(item.match.repo) : undefined;
    if (!repo || repo.classification === "fork" || repo.classification === "tutorial") continue;
    listed.push(candidate("resume", item.claim.name, item.claim.summary.trim() || null, repo));
  }

  const used = new Set(listed.map((item) => item.repo.name));
  const evidence = (project: Project) => (project.practices.tests ? 2 : 0) + (project.practices.ci ? 2 : 0) + project.technologies.length;
  const unlisted = report.projects
    .filter(
      (project) =>
        !used.has(project.name) &&
        project.classification === "original" &&
        project.name.toLowerCase() !== report.profile.username.toLowerCase() &&
        project.authoredShare !== null &&
        project.authoredShare >= 0.75 &&
        (project.commits ?? 0) >= MIN_UNLISTED_COMMITS &&
        evidence(project) > 0,
    )
    .sort((a, b) => evidence(b) - evidence(a) || (b.commits ?? 0) - (a.commits ?? 0) || a.name.localeCompare(b.name))
    .slice(0, MAX_UNLISTED)
    .map((project) => candidate("unlisted", readableRepoName(project.name), null, project));

  // With no verified facts there's nothing true to write beyond the name.
  return [...listed.filter((item) => item.facts.length > 0), ...unlisted].slice(0, MAX_CANDIDATES);
}

const list = (items: string[]) => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);

/** A plain, always-true line from the facts: the fallback when AI is unavailable or its line fails the check. */
export function templateLine(candidate: LineCandidate): { line: string; factIds: string[] } {
  const used: LineFact[] = [];
  const stack = candidate.facts.filter((fact) => fact.kind === "language" || fact.kind === "technology").slice(0, 4);
  used.push(...stack);
  const tests = candidate.facts.find((fact) => fact.kind === "tests");
  const ci = candidate.facts.find((fact) => fact.kind === "ci");
  const commits = candidate.facts.find((fact) => fact.kind === "commits");

  const team = TEAM_WORK.includes(candidate.authorship);
  let line = `${team ? "Contributed to" : "Built"} ${candidate.project}`;
  if (stack.length > 0) line += ` using ${list(stack.map((fact) => fact.text))}`;
  const practices = [tests && "automated tests", ci && "CI"].filter((item): item is string => Boolean(item));
  if (practices.length > 0) {
    line += `${stack.length > 0 ? "," : ""} with ${list(practices)}`;
    if (tests) used.push(tests);
    if (ci) used.push(ci);
  }
  if (commits && candidate.repo.commits !== null) {
    const percent = candidate.repo.authoredShare === null ? null : Math.round(candidate.repo.authoredShare * 100);
    line += team && percent !== null ? ` (wrote ${percent}% of ${candidate.repo.commits} commits)` : ` (${candidate.repo.commits} commits)`;
    used.push(commits);
  }
  return { line: `${line}.`, factIds: used.map((fact) => fact.id) };
}

// ---------------------------------------------------------------------------
// The evidence check for AI-written lines

export const LINE_REJECTIONS = [
  "too-long",
  "too-short",
  "no-facts",
  "unknown-technology",
  "invented-number",
  "impact-claim",
  "authorship-wording",
  "scale-claim",
  "injection",
] as const;
export type LineRejection = (typeof LINE_REJECTIONS)[number];

/** Results the report can't show: users, revenue, speed-ups. The student adds these themselves if they can prove them. */
const IMPACT = /\b(users?|customers?|clients?|downloads?|installs?|revenue|stars?|million|thousands?|faster|latency|uptime)\b/i;
/** Claims of sole authorship. Only fine when every commit is theirs. */
const SOLE = /\b(single-?handedly|solely|sole|alone|independently|solo)\b/i;
const TEAM_WORDS = /\b(contributed|co-?built|co-?developed|co-?created|collaborated|team)\b/i;
const LEADERSHIP = /\b(led|lead|leading|managed|mentored|owned)\b/i;
const SCALE = /\b(large-scale|enterprise|production-grade|production-ready|scalable|highly available)\b/i;
const INJECTION = /(https?:\/\/|www\.|[<>{}]|\b(ignore|instructions?|system prompt|as an ai)\b)/i;

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Numbers a line may use: the ones in the facts (commit counts, percentages, years). */
function allowedNumbers(facts: LineFact[]): Set<string> {
  return new Set(facts.flatMap((fact) => fact.text.match(/\d+/g) ?? []));
}

/**
 * Accepts an AI-written line only if everything checkable in it is in the
 * facts: technologies, numbers, and wording about who built it. Returns the
 * first rule it breaks.
 */
export function checkLine(line: string, factIds: string[], candidate: LineCandidate): { ok: true } | { ok: false; reason: LineRejection } {
  const words = line.trim().split(/\s+/).filter(Boolean);
  if (words.length > MAX_LINE_WORDS) return { ok: false, reason: "too-long" };
  if (words.length < MIN_LINE_WORDS) return { ok: false, reason: "too-short" };
  if (INJECTION.test(line)) return { ok: false, reason: "injection" };

  const known = new Set(candidate.facts.map((fact) => fact.id));
  if (!factIds.some((id) => known.has(id))) return { ok: false, reason: "no-facts" };

  // The project's own name can contain anything ("Fin-Track v2", "react-weather"); check the rest.
  let rest = line;
  for (const name of [candidate.project, candidate.repo.name, readableRepoName(candidate.repo.name)]) {
    rest = rest.replace(new RegExp(escapeRegExp(name), "gi"), " ");
  }

  const allowedTech = candidate.facts.filter((fact) => fact.kind === "language" || fact.kind === "technology").map((fact) => fact.text);
  if (findUngroundedTechnologies(rest, allowedTech).length > 0) return { ok: false, reason: "unknown-technology" };

  const numbers = allowedNumbers(candidate.facts);
  if ((rest.match(/\d+(?:[.,]\d+)?/g) ?? []).some((number) => !numbers.has(number))) return { ok: false, reason: "invented-number" };
  if (IMPACT.test(rest) || /\d+\s*[xX]\b/.test(rest)) return { ok: false, reason: "impact-claim" };

  const team = TEAM_WORK.includes(candidate.authorship);
  if (team && (!TEAM_WORDS.test(rest) || SOLE.test(rest) || LEADERSHIP.test(rest))) return { ok: false, reason: "authorship-wording" };
  if (!team && SOLE.test(rest) && candidate.repo.authoredShare !== 1) return { ok: false, reason: "authorship-wording" };
  if (!OWN_WORK.includes(candidate.authorship) && !team) return { ok: false, reason: "authorship-wording" };

  const proven = candidate.repo.practices.tests && candidate.repo.practices.ci;
  if (SCALE.test(rest) && !proven) return { ok: false, reason: "scale-claim" };
  return { ok: true };
}

/** Builds the line the user sees, choosing the AI line when it passed the check and the template otherwise. */
export function toResumeLine(candidate: LineCandidate, written: { line: string; factIds: string[]; source: ResumeLine["source"] }): ResumeLine {
  const cited = new Set(written.factIds);
  return {
    kind: candidate.kind,
    project: candidate.project,
    repo: candidate.repo.name,
    url: candidate.repo.url,
    original: candidate.original,
    line: written.line,
    source: written.source,
    facts: candidate.facts.filter((fact) => cited.has(fact.id)),
  };
}
