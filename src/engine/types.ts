/**
 * Engine input/output types. The engine is pure: it takes a normalized
 * profile snapshot and a clock, and returns a deterministic analysis. No
 * network, database, or framework code may be imported into src/engine.
 */

export interface RootEntry {
  name: string;
  type: "blob" | "tree";
}

export interface RepoFiles {
  readme?: string;
  packageJson?: string;
  requirementsTxt?: string;
  pyprojectToml?: string;
  /** Contents of .github/workflows/*.yml, keyed by file name. */
  workflows?: Record<string, string>;
}

/** A file in the repo's tree; `size` in bytes when known. */
export interface TreeFile {
  path: string;
  size: number | null;
  /** Git object ID for the complete file, independent of any text sample limit. */
  oid?: string;
}

/** A commit on the default branch, newest first. */
export interface RecentCommit {
  /** ISO date the commit was made. */
  at: string;
  message: string;
  /** GitHub login of the author, when the commit is linked to an account. */
  author: string | null;
  /** GitHub Actions result for this commit; null when no workflow concluded on it. */
  ci: "success" | "failure" | null;
  /** Files associated with passing GitHub Actions suites on this commit. */
  passingWorkflows?: string[];
  /** Lines added; absent on older snapshots. */
  additions?: number | null;
}

/** Result of requesting the repo's homepage URL during analysis. */
export interface HomepageCheck {
  ok: boolean;
  /** HTTP status, or null when there was no answer. */
  status: number | null;
  /** Short reason, e.g. "HTTP 404", "timed out", "private address". */
  reason: string;
}

/** A workflow that hasn't finished on the newest commit, judged by its last finished run instead. */
export interface PendingRun {
  /** Workflow file, e.g. ".github/workflows/ci.yml". */
  path: string;
  /** The earlier commit whose run finished. */
  committedAt: string;
  /** That run's successful steps; empty when it failed. */
  passingSteps: string[];
}

export interface RepoInput {
  name: string;
  url: string;
  description: string | null;
  homepageUrl: string | null;
  isFork: boolean;
  isArchived: boolean;
  isTemplate: boolean;
  isEmpty: boolean;
  diskUsageKb: number | null;
  stars: number;
  forks: number;
  createdAt: string;
  pushedAt: string | null;
  primaryLanguage: string | null;
  license: string | null;
  topics: string[];
  /** Language → bytes, from GitHub's linguist stats. */
  languages: Record<string, number>;
  /** Root directory listing of the default branch; null if not fetched. */
  rootEntries: RootEntry[] | null;
  /** Git object ID of the default branch root tree. */
  rootTreeOid?: string | null;
  /** A pinned default-branch revision and its observed successful Actions steps, keyed by workflow path. */
  head?: {
    oid: string;
    committedAt: string;
    passingSteps: Record<string, string[]> | null;
    /** Test workflows still running on this revision, each with its last finished run on an earlier commit. */
    pendingRuns?: PendingRun[];
  } | null;
  /** Commits on the default branch, total and authored by the profile owner; null if unknown. */
  commitCount: number | null;
  authoredCommitCount: number | null;
  /** Key file contents; only fetched for the most relevant repositories. */
  files: RepoFiles | null;
  /** Name of the default branch, for links; not used in scoring. */
  defaultBranch?: string | null;
  /** The social image the owner uploaded, if any; not used in scoring. */
  image?: string;
  /**
   * Proof fields. Absent or null means "not read" (an older snapshot, a repo
   * outside the inspected set, or a failed request): the engine then gives
   * the old name-based evidence half credit instead of treating it as false.
   */
  /** Files up to four levels deep, generated folders skipped. */
  tree?: TreeFile[] | null;
  /** Contents of the test and source files chosen by `pickSampleFiles`, keyed by path. */
  samples?: Record<string, string> | null;
  /** The latest commits on the default branch, with their CI result. */
  recentCommits?: RecentCommit[] | null;
  /** Whether `homepageUrl` answered; absent when it wasn't checked. */
  homepageCheck?: HomepageCheck | null;
  /** Releases, tags and closed issues; absent on older snapshots. */
  releases?: number | null;
  tags?: number | null;
  closedIssues?: number | null;
  /** The owner's commits made at least `LIFESPAN_DAYS` before the last push: proof the project lived for months. */
  earlyAuthoredCommits?: number | null;
}

/** A pull request the user opened that someone else merged into a repo the user doesn't own. */
export interface MergedPullRequest {
  /** "owner/name" of the target repository. */
  repo: string;
  owner: string;
  stars: number;
  mergedAt: string;
  mergedBy: string | null;
}

export interface ContributionDay {
  date: string; // YYYY-MM-DD
  count: number;
}

/** The contribution calendar as one count per day, oldest first, from `from` to `to` (YYYY-MM-DD) with no gaps. */
export interface ActivityCalendar {
  from: string;
  to: string;
  days: number[];
}

/**
 * What GitHub didn't return on this read although it was asked for, by repo
 * name. Empty lists mean the read was complete; limits that always apply
 * (24 inspected repos, 12 with files read) are not gaps.
 */
export interface ReadGaps {
  /** The repository list stopped early. */
  repositories: boolean;
  /** Root listing, README, manifests and commits missing. */
  details: string[];
  /** Commit counts missing, so authorship is unknown. */
  authorship: string[];
  trees: string[];
  samples: string[];
  /** Releases, tags and closed issues missing for every inspected repo. */
  maintenance: boolean;
}

export const UNREAD_PARTS = ["repositories", "details", "files", "authorship", "maintenance", "calendar"] as const;
export type UnreadPart = (typeof UNREAD_PARTS)[number];

/** The scores a complete read could have given, when this one was incomplete. */
export interface PartialRead {
  low: number;
  high: number;
  /** Some repos were never listed or opened, so `high` is not an upper bound. */
  openEnded: boolean;
  missing: UnreadPart[];
}

export interface ProfileInput {
  login: string;
  name: string | null;
  bio: string | null;
  avatarUrl: string;
  url: string;
  createdAt: string;
  followers: number;
  following: number;
  publicRepoCount: number;
  repos: RepoInput[];
  /** Last ~365 days of the contribution calendar; null if unavailable. */
  contributions: ContributionDay[] | null;
  /** The user's most recent merged pull requests (any repo); absent or null when not fetched. */
  mergedPullRequests?: MergedPullRequest[] | null;
  /** Absent on snapshots saved before gaps were tracked. */
  readGaps?: ReadGaps;
}

// ---------------------------------------------------------------- output

export const TECH_CATEGORIES = ["frontend", "backend", "database", "devops", "ai", "testing"] as const;
export type TechCategory = (typeof TECH_CATEGORIES)[number];

export type EvidenceSource = "dependency" | "config-file" | "workflow" | "language" | "topic" | "readme";

export interface TechnologyEvidence {
  repo: string;
  source: EvidenceSource;
}

export interface DetectedTechnology {
  name: string;
  category: TechCategory | "language";
  /** Strong evidence = dependency, config file, workflow, or language bytes. Only strong evidence counts toward the score. */
  strength: "strong" | "weak";
  evidence: TechnologyEvidence[];
}

export type RepoClassification = "original" | "tutorial" | "low-authorship" | "fork" | "empty";

export interface RepoAssessment {
  name: string;
  url: string;
  classification: RepoClassification;
  /** 0–1 multiplier applied to everything this repo contributes. */
  weight: number;
  reasons: string[];
}

export interface Evidence {
  repo: string;
  detail: string;
}

export interface Signal {
  id: string;
  label: string;
  points: number;
  maxPoints: number;
  evidence: Evidence[];
  /** Checked but not counted, with the reason: shown under the evidence, never scored. */
  notes?: Evidence[];
}

export const SCORE_CATEGORY_IDS = [
  "repositoryQuality",
  "projectComplexity",
  "skillDiversity",
  "activity",
  "engineeringPractices",
  "collaboration",
] as const;
export type ScoreCategoryId = (typeof SCORE_CATEGORY_IDS)[number];

export interface CategoryScore {
  id: ScoreCategoryId;
  label: string;
  score: number;
  max: number;
  signals: Signal[];
}

export interface SkillCoverage {
  category: TechCategory;
  label: string;
  /** Detected technologies in this category as a share of the known taxonomy, 0–100. */
  value: number;
}

export interface RepoStats {
  total: number;
  original: number;
  tutorial: number;
  lowAuthorship: number;
  forks: number;
  empty: number;
}

export interface EngineResult {
  version: string;
  score: number;
  categories: CategoryScore[];
  technologies: DetectedTechnology[];
  techByCategory: Record<TechCategory, string[]>;
  /** Language → share of bytes across weighted original repos, 0–100. */
  languageShare: Record<string, number>;
  skillCoverage: SkillCoverage[];
  repos: RepoAssessment[];
  repoStats: RepoStats;
  evidenceCoverage: {
    eligibleRepositories: number;
    inspectedRepositories: number;
    sourceSampledRepositories: number;
    unverifiedDependencies: number;
    calendarAvailable: boolean;
  };
  /** Repo names ordered by how much evidence they contribute; best first. */
  topRepos: string[];
  /** Per-repo facts for every inspected (non-empty, non-fork) repo, best first; used to check resume claims. */
  projects: ProjectFacts[];
  /** The daily contribution calendar; null when GitHub didn't return it. */
  activity: ActivityCalendar | null;
}

export interface ProjectFacts {
  name: string;
  url: string;
  description: string | null;
  topics: string[];
  createdAt: string;
  pushedAt: string | null;
  classification: RepoClassification;
  /** Commits on the default branch; null when not counted. */
  commits: number | null;
  /**
   * Share of those commits authored by the profile owner, 0–1. Null when
   * unknown, or when GitHub links none of the profile's commits to the
   * account (usually a different commit email), so 0 would be misleading.
   */
  authoredShare: number | null;
  /** Technologies with strong (code) evidence in this repo, languages excluded. */
  technologies: string[];
  practices: { tests: boolean; ci: boolean };
  /** The social image the owner uploaded to GitHub, if any. */
  image?: string;
}
