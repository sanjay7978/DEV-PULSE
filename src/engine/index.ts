import { classifyRepo, isAuthorshipReliable } from "./classify";
import { extractRepoFacts, type RepoFacts } from "./facts";
import { scoreProfile } from "./scoring";
import { computeLanguageShare, computeSkillCoverage, detectTechnologies, groupByCategory } from "./technology";
import type { EngineResult, ProfileInput, RepoAssessment, RepoStats } from "./types";

export * from "./types";
export { CATEGORY_MAX } from "./scoring";
export { findUngroundedTechnologies, groundingVocabulary } from "./grounding";
export * from "./roles";

/**
 * Bump whenever scoring logic changes in a way that changes results.
 * Cached analyses are keyed by this, so a bump invalidates them.
 */
export const SCORING_VERSION = "2026.10.1";

function rankRepos(facts: RepoFacts[], assessments: Map<string, RepoAssessment>): string[] {
  const value = (item: RepoFacts) => {
    const weight = assessments.get(item.repo.name)?.weight ?? 0;
    const readme = item.readme && item.readme.contentLength >= 300 && !item.readme.isBoilerplate ? 1 : 0;
    const demo = item.repo.homepageUrl ? 1 : 0;
    const practices = (item.tests.length > 0 ? 1 : 0) + (item.ci.length > 0 ? 1 : 0);
    const stars = Math.log10(1 + item.repo.stars);
    return weight * (1 + readme + demo + practices + item.capabilities.size * 0.5 + stars);
  };
  return facts
    .filter((item) => (assessments.get(item.repo.name)?.weight ?? 0) > 0)
    .map((item) => ({ name: item.repo.name, value: value(item) }))
    .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name))
    .map((item) => item.name);
}

function repoStats(assessments: RepoAssessment[]): RepoStats {
  const count = (classification: RepoAssessment["classification"]) =>
    assessments.filter((assessment) => assessment.classification === classification).length;
  return {
    total: assessments.length,
    original: count("original"),
    tutorial: count("tutorial"),
    lowAuthorship: count("low-authorship"),
    forks: count("fork"),
    empty: count("empty"),
  };
}

/**
 * Pure and deterministic: the same profile snapshot and `now` always
 * produce the same result. Repos are processed in name order so input
 * ordering can't change anything.
 */
export function analyzeProfile(profile: ProfileInput, now: Date): EngineResult {
  const facts = [...profile.repos].sort((a, b) => a.name.localeCompare(b.name)).map(extractRepoFacts);
  const authorshipReliable = isAuthorshipReliable(facts);
  const assessmentList = facts.map((item) => classifyRepo(item, profile.login, authorshipReliable));
  const assessments = new Map(assessmentList.map((assessment) => [assessment.name, assessment]));

  const languageShare = computeLanguageShare(facts, assessments);
  const technologies = detectTechnologies(facts, assessments, languageShare);
  const techByCategory = groupByCategory(technologies);

  const categories = scoreProfile(
    { facts, assessments, technologies, techByCategory, contributions: profile.contributions, now },
    authorshipReliable,
  );

  return {
    version: SCORING_VERSION,
    score: categories.reduce((total, item) => total + item.score, 0),
    categories,
    technologies,
    techByCategory,
    languageShare,
    skillCoverage: computeSkillCoverage(techByCategory),
    repos: assessmentList,
    repoStats: repoStats(assessmentList),
    topRepos: rankRepos(facts, assessments),
  };
}
