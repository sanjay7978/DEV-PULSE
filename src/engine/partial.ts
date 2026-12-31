import { isTestPath, MIN_SOURCE_SAMPLES, PYTHON_MODULES } from "./evidence";
import { parsePackageJson, parsePyproject, parseRequirements } from "./facts";
import { analyzeProfile } from "./index";
import type { ContributionDay, EngineResult, PartialRead, ProfileInput, ReadGaps, RepoInput, UnreadPart } from "./types";

/**
 * How far a score could move because GitHub didn't return everything it was
 * asked for. The same profile is scored twice more by the real engine: once
 * assuming the worst about each missing piece (no tests, nothing imported,
 * nobody's commits) and once assuming the best. Pure and deterministic.
 */

const TEST_FILE = 'test("works", () => {\n  expect(run(input)).toBe(expected);\n});\n';
const EMPTY_FILE = "// no imports, no test cases\n";
const DAY_MS = 86_400_000;

/** Code that imports every dependency the repo declares. */
function importLines(repo: RepoInput): string {
  const npm = parsePackageJson(repo.files?.packageJson).dependencies.map((name) => `import ${JSON.stringify(name)};`);
  const python = [...parseRequirements(repo.files?.requirementsTxt), ...parsePyproject(repo.files?.pyprojectToml)];
  return [...npm, ...python.map((name) => `import ${PYTHON_MODULES[name] ?? name.replace(/-/g, "_")}`)].join("\n");
}

function fillFiles(repo: RepoInput, best: boolean, treeMissing: boolean): RepoInput {
  const tree = treeMissing
    ? best
      ? ["test/a.test.js", "test/b.test.js", "src/a.js", "src/b.js", "src/c.js"].map((path) => ({ path, size: null }))
      : []
    : (repo.tree ?? []);
  const tests = tree.filter((file) => isTestPath(file.path)).map((file) => file.path);
  // Enough source files for the engine to judge imports, under names no real file uses.
  const sources = Array.from({ length: MIN_SOURCE_SAMPLES }, (_, index) => `unread-${index}.js`);
  return {
    ...repo,
    tree,
    samples: {
      ...Object.fromEntries(tests.map((path) => [path, best ? TEST_FILE : EMPTY_FILE])),
      ...Object.fromEntries(sources.map((path) => [path, best ? importLines(repo) : EMPTY_FILE])),
    },
  };
}

function everyWeek(now: Date): ContributionDay[] {
  return Array.from({ length: 52 }, (_, week) => ({ date: new Date(now.getTime() - (week * 7 + 1) * DAY_MS).toISOString().slice(0, 10), count: 1 }));
}

/** The profile with every gap filled in the user's favour, or against it. */
function assume(profile: ProfileInput, gaps: ReadGaps, now: Date, best: boolean): ProfileInput {
  const trees = new Set(gaps.trees);
  const files = new Set([...gaps.trees, ...gaps.samples]);
  const authorship = new Set(gaps.authorship);
  return {
    ...profile,
    repos: profile.repos.map((repo) => {
      let filled = files.has(repo.name) ? fillFiles(repo, best, trees.has(repo.name)) : repo;
      if (authorship.has(repo.name)) filled = { ...filled, commitCount: 200, authoredCommitCount: best ? 200 : 0, earlyAuthoredCommits: best ? 20 : 0 };
      if (gaps.maintenance && repo.rootEntries !== null) filled = { ...filled, releases: best ? 1 : 0, tags: 0, closedIssues: best ? 3 : 0 };
      return filled;
    }),
    contributions: profile.contributions ?? (best ? everyWeek(now) : [{ date: now.toISOString().slice(0, 10), count: 0 }]),
    mergedPullRequests:
      profile.mergedPullRequests ??
      (best ? Array.from({ length: 5 }, (_, index) => ({ repo: `unread-${index}/repo`, owner: `unread-${index}`, stars: 1_000, mergedAt: now.toISOString(), mergedBy: "maintainer" })) : []),
  };
}

/** Null when everything was read, or when what's missing can't change the score. */
export function partialRead(profile: ProfileInput, now: Date, baseline: EngineResult): PartialRead | null {
  const gaps = profile.readGaps;
  if (!gaps) return null;
  const missing: UnreadPart[] = [
    ...(gaps.repositories ? (["repositories"] as const) : []),
    ...(gaps.details.length > 0 ? (["details"] as const) : []),
    ...(gaps.trees.length + gaps.samples.length > 0 ? (["files"] as const) : []),
    ...(gaps.authorship.length > 0 ? (["authorship"] as const) : []),
    ...(gaps.maintenance ? (["maintenance"] as const) : []),
    ...(profile.contributions === null ? (["calendar"] as const) : []),
  ];
  if (missing.length === 0) return null;

  // A repo that was never listed or opened has no upper bound worth stating.
  const openEnded = gaps.repositories || gaps.details.length > 0;
  const low = Math.min(baseline.score, analyzeProfile(assume(profile, gaps, now, false), now).score);
  const high = Math.max(baseline.score, analyzeProfile(assume(profile, gaps, now, true), now).score);
  return low === high && !openEnded ? null : { low, high, openEnded, missing };
}
