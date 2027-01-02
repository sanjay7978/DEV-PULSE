import { normalizeActivity } from "./activity";
import { classifyRepo, isAuthorshipReliable } from "./classify";
import { applyDuplicateWeights, sourceFingerprint } from "./duplicates";
import { ciProof, isSourcePath } from "./evidence";
import { extractRepoFacts, type RepoFacts } from "./facts";
import { scoreProfile } from "./scoring";
import { computeLanguageShare, computeSkillCoverage, detectTechnologies, groupByCategory } from "./technology";
import type { EngineResult, ProfileInput, ProjectFacts, RepoAssessment, RepoInput, RepoStats } from "./types";

export * from "./types";
export { CATEGORY_MAX } from "./scoring";
export { curve, LIFESPAN_DAYS, SCORING_CONFIG } from "./config";
export { findUngroundedTechnologies, groundingVocabulary } from "./grounding";
export * from "./roles";
export { MAX_ACTIVITY_DAYS, normalizeActivity } from "./activity";

/**
 * Bump whenever scoring logic changes in a way that changes results.
 * Cached analyses are keyed by this, so a bump invalidates them.
 */
export const SCORING_VERSION = "2026.12.9";

function rankRepos(facts: RepoFacts[], assessments: Map<string, RepoAssessment>): string[] {
  const value = (item: RepoFacts) => {
    const weight = assessments.get(item.repo.name)?.weight ?? 0;
    const readme = item.readme && item.readme.contentLength >= 300 && !item.readme.isBoilerplate ? 1 : 0;
    const demo = item.repo.homepageUrl ? 1 : 0;
    const practices = (item.testProof.value > 0 ? 1 : 0) + (item.ci.length > 0 ? 1 : 0);
    const stars = Math.log10(1 + item.repo.stars);
    return weight * (1 + readme + demo + practices + item.capabilities.size * 0.5 + stars);
  };
  return facts
    .filter((item) => (assessments.get(item.repo.name)?.weight ?? 0) > 0)
    .map((item) => ({ name: item.repo.name, value: value(item) }))
    .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name))
    .map((item) => item.name);
}

/** Repos whose files were inspected, in evidence order, reduced to the facts a resume claim can be checked against. */
function projectFacts(
  facts: RepoFacts[],
  assessments: Map<string, RepoAssessment>,
  topRepos: string[],
  languages: Set<string>,
  authorshipReliable: boolean,
  now: Date,
): ProjectFacts[] {
  const rank = new Map(topRepos.map((name, index) => [name, index]));
  return facts
    .filter((item) => item.repo.rootEntries !== null && !item.repo.isFork && !item.repo.isEmpty)
    .sort((a, b) => (rank.get(a.repo.name) ?? Infinity) - (rank.get(b.repo.name) ?? Infinity) || a.repo.name.localeCompare(b.repo.name))
    .map((item) => {
      const { repo } = item;
      return {
        name: repo.name,
        url: repo.url,
        description: repo.description,
        topics: repo.topics,
        createdAt: repo.createdAt,
        pushedAt: repo.pushedAt,
        classification: assessments.get(repo.name)?.classification ?? "original",
        commits: repo.commitCount,
        authoredShare:
          authorshipReliable && repo.commitCount && repo.authoredCommitCount !== null
            ? Math.round(Math.min(1, repo.authoredCommitCount / repo.commitCount) * 100) / 100
            : null,
        technologies: [...item.strongTech.keys()].filter((name) => !languages.has(name)).sort(),
        practices: { tests: item.testProof.value > 0, ci: ciProof(repo, item.ci, now).state === "passing" },
        ...(repo.image ? { image: repo.image } : {}),
      };
    });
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

/** What `analyzeProfile` reads from one repo on its own, whatever the other repos are. */
export interface RepoReader {
  facts: typeof extractRepoFacts;
  fingerprint: typeof sourceFingerprint;
}

const READ_EVERY_TIME: RepoReader = { facts: extractRepoFacts, fingerprint: sourceFingerprint };

function remember<T>(read: (repo: RepoInput) => T): (repo: RepoInput) => T {
  const known = new WeakMap<RepoInput, { value: T }>();
  return (repo) => {
    let entry = known.get(repo);
    if (!entry) known.set(repo, (entry = { value: read(repo) }));
    return entry.value;
  };
}

/**
 * For scoring many variants of one profile: a repo object seen before keeps
 * its facts, so only the repos that changed are read again. Repos must be
 * replaced, never mutated, between runs.
 */
export function rememberingReader(): RepoReader {
  return { facts: remember(extractRepoFacts), fingerprint: remember(sourceFingerprint) };
}

/**
 * Pure and deterministic: the same profile snapshot and `now` always
 * produce the same result. Repos are processed in name order so input
 * ordering can't change anything.
 */
export function analyzeProfile(profile: ProfileInput, now: Date, reader: RepoReader = READ_EVERY_TIME): EngineResult {
  const facts = [...profile.repos].sort((a, b) => a.name.localeCompare(b.name)).map((repo) => reader.facts(repo));
  const authorshipReliable = isAuthorshipReliable(facts);
  const assessmentList = facts.map((item) => classifyRepo(item, profile.login, authorshipReliable));
  applyDuplicateWeights(facts.map(({ repo }, index) => ({ repo, assessment: assessmentList[index] })), reader.fingerprint);

  const assessments = new Map(assessmentList.map((assessment) => [assessment.name, assessment]));

  const languageShare = computeLanguageShare(facts, assessments);
  const technologies = detectTechnologies(facts, assessments, languageShare);
  const techByCategory = groupByCategory(technologies);

  const topRepos = rankRepos(facts, assessments);
  const categories = scoreProfile(
    {
      facts,
      assessments,
      technologies,
      techByCategory,
      contributions: profile.contributions,
      now,
      login: profile.login,
      authorshipReliable,
      mergedPullRequests: profile.mergedPullRequests,
    },
  );

  const eligible = facts.filter(({ repo }) => !repo.isFork && !repo.isEmpty);
  const inspected = eligible.filter(({ repo }) => repo.rootEntries !== null);
  const counted = facts.filter(({ repo }) => (assessments.get(repo.name)?.weight ?? 0) > 0);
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
    evidenceCoverage: {
      eligibleRepositories: eligible.length,
      inspectedRepositories: inspected.length,
      sourceSampledRepositories: inspected.filter(({ repo }) => Object.keys(repo.samples ?? {}).some(isSourcePath)).length,
      unverifiedDependencies: counted.reduce((total, repo) => total + repo.unverifiedDependencies.size, 0),
      calendarAvailable: profile.contributions !== null,
    },
    topRepos,
    projects: projectFacts(facts, assessments, topRepos, new Set(technologies.filter((item) => item.category === "language").map((item) => item.name)), authorshipReliable, now),
    activity: normalizeActivity(profile.contributions),
  };
}
