import type { RepoFacts } from "./facts";
import type { RepoAssessment } from "./types";

/**
 * Decides how much each repository should count. Forks and empty repos count
 * for nothing; tutorial clones, unmodified boilerplate, bulk uploads, and
 * repos mostly written by someone else are discounted. Every discount comes
 * with a human-readable reason that is shown in the report.
 */

const TUTORIAL_TOKENS = new Set([
  "todo", "todos", "todolist", "todoapp", "calculator", "tictactoe", "helloworld", "tutorial", "tutorials",
  "course", "bootcamp", "practice", "exercise", "exercises", "clone", "learning", "100days", "weather", "quiz",
  "stopwatch", "netflix", "spotify",
]);
const TUTORIAL_PHRASES = [
  "tic-tac-toe", "hello-world", "weather-app", "my-first", "100-days-of", "to-do", "rock-paper-scissors", "currency-converter",
  "password-generator", "qr-code-generator", "expense-tracker", "landing-page", "digital-clock", "random-quote", "number-guessing",
  "guess-the-number", "snake-game", "memory-game", "dice-game", "bmi-calculator", "age-calculator", "drum-kit", "simon-game",
  "image-slider", "form-validation", "color-picker",
];

export function looksLikeTutorialName(name: string): boolean {
  const normalized = name.toLowerCase().replace(/[_.\s]+/g, "-");
  const tokens = normalized.split("-").filter(Boolean);
  return tokens.some((token) => TUTORIAL_TOKENS.has(token)) || TUTORIAL_PHRASES.some((phrase) => normalized.includes(phrase));
}

/** Unmodified framework boilerplate. */
const BOILERPLATE_WEIGHT = 0.3;
/** A tutorial name with a thin history: the course project, uploaded. */
const TUTORIAL_WEIGHT = 0.25;
/** A tutorial name the owner kept building on for months: real work, a little doubt left. */
const TUTORIAL_WITH_HISTORY_WEIGHT = 0.7;
/** Owner commits (or commits, when authorship is unknown) that make a tutorial-named repo more than a clone. */
export const TUTORIAL_HISTORY_COMMITS = 15;
/** Code that arrived in this many commits or fewer is a bulk upload. */
const BULK_UPLOAD_COMMITS = 2;
const BULK_UPLOAD_FACTOR = 0.3;
/** One commit adding at least this many lines, and this share of the recent additions, shows little process. */
export const HUGE_COMMIT_LINES = 5_000;
const HUGE_COMMIT_SHARE = 0.6;
const HUGE_COMMIT_FACTOR = 0.85;
/** A repo counts fully once the owner wrote this share of its human commits; below that its weight falls in proportion. */
export const FULL_AUTHORSHIP_SHARE = 0.6;
/** Floor for repos the owner barely touched, so a real contribution still shows. */
export const MIN_AUTHORSHIP_FACTOR = 0.1;
/** Below this share the repo is labelled "low-authorship". */
const LOW_AUTHORSHIP_SHARE = 0.25;
/** Authorship is only judged on repos with at least this many commits. */
const MIN_COMMITS_FOR_AUTHORSHIP = 5;

export function isBotLogin(login: string | null): boolean {
  return login !== null && /\[bot\]$|^(?:dependabot|renovate|github-actions|greenkeeper|snyk-bot|imgbot|allcontributors)(?:-|$)/i.test(login);
}

/**
 * The owner's share of a repo's human commits. Bot commits (Dependabot,
 * Renovate…) are estimated from the recent-commit sample and left out of the
 * total, so a busy bot can't make a solo project look shared, nor pad one.
 */
export function authorshipShare(
  repo: RepoFacts["repo"],
  authorshipReliable: boolean,
): { share: number; factor: number; humanCommits: number; bots: number; notes: string[] } | null {
  const { commitCount, authoredCommitCount } = repo;
  if (!authorshipReliable || commitCount === null || authoredCommitCount === null || commitCount < MIN_COMMITS_FOR_AUTHORSHIP) return null;
  const sample = repo.recentCommits ?? [];
  const botsInSample = sample.filter((commit) => isBotLogin(commit.author)).length;
  const botShare = sample.length >= MIN_COMMITS_FOR_AUTHORSHIP ? botsInSample / sample.length : 0;
  const bots = Math.round(commitCount * botShare);
  const humanCommits = Math.max(authoredCommitCount, commitCount - bots, 1);
  const share = Math.min(1, authoredCommitCount / humanCommits);
  const factor = Math.max(MIN_AUTHORSHIP_FACTOR, Math.min(1, share / FULL_AUTHORSHIP_SHARE));
  const notes = bots > 0 ? [`${botsInSample} of the latest ${sample.length} commits are by bots; about ${bots} bot commits left out of the total`] : [];
  return { share, factor: Math.round(factor * 100) / 100, humanCommits, bots, notes };
}

/**
 * @param authorshipReliable false when no repo has any commits attributed to
 *   the user, which usually means they commit with an email not linked to
 *   their GitHub account. Authorship-based discounts are then skipped.
 */
export function classifyRepo(facts: RepoFacts, login: string, authorshipReliable: boolean): RepoAssessment {
  const { repo } = facts;
  const base = { name: repo.name, url: repo.url };

  if (repo.isFork) return { ...base, classification: "fork", weight: 0, reasons: ["Fork of another repository"] };
  if (repo.isEmpty || repo.diskUsageKb === 0) {
    return { ...base, classification: "empty", weight: 0, reasons: ["Repository is empty"] };
  }

  const reasons: string[] = [];
  let classification: RepoAssessment["classification"] = "original";
  let weight = 1;

  const { commitCount, authoredCommitCount } = repo;
  if (facts.readme?.isBoilerplate) {
    classification = "tutorial";
    weight = BOILERPLATE_WEIGHT;
    reasons.push("README is unmodified framework boilerplate");
  } else if (looksLikeTutorialName(repo.name)) {
    const history = (authorshipReliable ? authoredCommitCount : commitCount) ?? 0;
    const lived = (repo.earlyAuthoredCommits ?? 0) > 0;
    if (history >= TUTORIAL_HISTORY_COMMITS && lived) {
      weight = TUTORIAL_WITH_HISTORY_WEIGHT;
      reasons.push(`Name matches a common tutorial project, but ${history} commits over months: counted at ${Math.round(TUTORIAL_WITH_HISTORY_WEIGHT * 100)}%`);
    } else {
      classification = "tutorial";
      weight = TUTORIAL_WEIGHT;
      reasons.push(`Name matches a common tutorial project, with ${history} commit${history === 1 ? "" : "s"}`);
    }
  }

  const authorship = authorshipShare(repo, authorshipReliable);
  if (authorship) {
    reasons.push(...authorship.notes);
    if (authorship.factor < 1) {
      if (classification === "original" && authorship.share < LOW_AUTHORSHIP_SHARE) classification = "low-authorship";
      weight *= authorship.factor;
      reasons.push(
        `@${login} authored ${authoredCommitCount} of ${authorship.humanCommits} commits${authorship.bots > 0 ? " by people" : ""} (counted at ${Math.round(authorship.factor * 100)}%)`,
      );
    }
  }

  if (commitCount !== null && commitCount <= BULK_UPLOAD_COMMITS) {
    weight *= BULK_UPLOAD_FACTOR;
    reasons.push(`Only ${commitCount} commit${commitCount === 1 ? "" : "s"}: the code arrived as a bulk upload (counted at ${Math.round(BULK_UPLOAD_FACTOR * 100)}%)`);
  } else {
    const huge = hugeCommit(repo);
    if (huge) {
      weight *= HUGE_COMMIT_FACTOR;
      reasons.push(`One commit added ${huge.lines.toLocaleString("en-US")} lines (${Math.round(huge.share * 100)}% of recent changes): low evidence of process`);
    }
  }

  return { ...base, classification, weight: Math.round(weight * 100) / 100, reasons };
}

/** The one commit in the sample that holds most of the recent changes, if any. */
export function hugeCommit(repo: RepoFacts["repo"]): { lines: number; share: number } | null {
  const sizes = (repo.recentCommits ?? []).map((commit) => commit.additions ?? 0);
  const total = sizes.reduce((sum, value) => sum + value, 0);
  const lines = Math.max(0, ...sizes);
  return lines >= HUGE_COMMIT_LINES && total > 0 && lines / total >= HUGE_COMMIT_SHARE ? { lines, share: lines / total } : null;
}

export function isAuthorshipReliable(facts: RepoFacts[]): boolean {
  return facts.some((item) => !item.repo.isFork && (item.repo.authoredCommitCount ?? 0) > 0);
}
