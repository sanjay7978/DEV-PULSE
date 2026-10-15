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
  "course", "bootcamp", "practice", "exercise", "exercises", "clone", "learning", "100days",
]);
const TUTORIAL_PHRASES = ["tic-tac-toe", "hello-world", "weather-app", "my-first", "100-days-of", "to-do"];

export function looksLikeTutorialName(name: string): boolean {
  const normalized = name.toLowerCase().replace(/[_.\s]+/g, "-");
  const tokens = normalized.split("-").filter(Boolean);
  return tokens.some((token) => TUTORIAL_TOKENS.has(token)) || TUTORIAL_PHRASES.some((phrase) => normalized.includes(phrase));
}

const TUTORIAL_WEIGHT = 0.3;
const LOW_AUTHORSHIP_WEIGHT = 0.5;
const BULK_UPLOAD_FACTOR = 0.6;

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

  if (facts.readme?.isBoilerplate) {
    classification = "tutorial";
    weight = TUTORIAL_WEIGHT;
    reasons.push("README is unmodified framework boilerplate");
  } else if (looksLikeTutorialName(repo.name)) {
    classification = "tutorial";
    weight = TUTORIAL_WEIGHT;
    reasons.push("Name matches a common tutorial or practice project");
  }

  const { commitCount, authoredCommitCount } = repo;
  if (
    authorshipReliable &&
    classification === "original" &&
    commitCount !== null &&
    authoredCommitCount !== null &&
    commitCount >= 5 &&
    authoredCommitCount / commitCount < 0.25
  ) {
    classification = "low-authorship";
    weight = LOW_AUTHORSHIP_WEIGHT;
    reasons.push(`@${login} authored ${authoredCommitCount} of ${commitCount} commits`);
  }

  if (commitCount !== null && commitCount <= 2) {
    weight *= BULK_UPLOAD_FACTOR;
    reasons.push(`Only ${commitCount} commit${commitCount === 1 ? "" : "s"} (likely a bulk upload)`);
  }

  return { ...base, classification, weight: Math.round(weight * 100) / 100, reasons };
}

export function isAuthorshipReliable(facts: RepoFacts[]): boolean {
  return facts.some((item) => !item.repo.isFork && (item.repo.authoredCommitCount ?? 0) > 0);
}
