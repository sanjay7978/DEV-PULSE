/**
 * Every target and threshold the score uses, in one place. A target is the
 * amount of evidence that earns about 80% of a signal's points; the curve
 * reaches full points at `fullAt` × target. Changing any value changes
 * results: bump SCORING_VERSION in index.ts.
 */
export const SCORING_CONFIG = {
  /**
   * Points per signal, by category. Category maximums are the sums (100 in
   * all; a unit test checks it).
   */
  points: {
    repositoryQuality: { "readme-coverage": 7, "readme-depth": 5, "live-demo": 4, license: 3, metadata: 3 },
    projectComplexity: { "multi-layer": 10, "integration-breadth": 6, "substantial-code": 4 },
    skillDiversity: { categories: 8, technologies: 5 },
    activity: { consistency: 6, stretch: 3, recency: 2, lifespan: 4 },
    engineeringPractices: { tests: 4, ci: 3, "type-safety": 2, containers: 1, "commit-messages": 3, maintenance: 2 },
    collaboration: { "external-prs": 12, reach: 3 },
  },
  curve: {
    /** Steepness of 1 − e^(−k·v/T). Higher k pays more for the first few repos. */
    k: 1,
    /** Full points at this multiple of the target. */
    fullAt: 1.5,
  },
  /** Points taken off engineering practices per repo with a committed secret, and at most. */
  secrets: { perRepo: 2, cap: 4 },
  targets: {
    /** Repos with a substantive README. */
    readmes: 8,
    /** READMEs with sections and setup/usage or code examples. */
    docs: 6,
    /** Repos with a homepage URL. */
    demos: 5,
    licenses: 6,
    /** Repos with a description and topics. */
    metadata: 8,
    /** Repos combining 3+ capabilities, or deep codebases in any field (2 capabilities, or a smaller codebase, count half). */
    multiLayer: 5,
    /** Distinct capabilities (auth, database, realtime…) and fields (systems, native apps…) across repos. */
    integrationBreadth: 8,
    /** Repos with at least `substantialCodeBytes` of source. */
    substantialCode: 5,
    /** Distinct code-backed technologies. */
    technologies: 15,
    /** Weeks with contributions in the last 52. */
    activeWeeks: 40,
    /** Months with a push in the last 12, when the calendar is unavailable. */
    activeMonthsFallback: 9,
    /** Longest run of consecutive active weeks. */
    activeStretch: 12,
    /** Longest run of consecutive months with a push, when the calendar is unavailable. */
    activeStretchMonthsFallback: 4,
    /** Repos whose authored commits span `LIFESPAN_DAYS` or more. */
    lifespan: 3,
    /** Repos with releases/tags or closed issues. */
    maintenance: 3,
    /** Distinct repos of others with a merged pull request (well-starred ones count fully). */
    externalPrs: 3,
    /** Stars + forks on the user's own original repos. */
    reach: 20,
    tests: 4,
    ci: 4,
    typed: 4,
    containers: 2,
  },
  /** Engineering areas that earn full points, out of TECH_CATEGORIES and the fields in fields.ts; a share, so it stays linear. */
  engineeringAreas: 6,
  thresholds: {
    readmeChars: 300,
    docsHeadings: 3,
    describedChars: 15,
    substantialCodeBytes: 40_000,
    /** One codebase this large, built over this many of the owner's commits, is as complex as a multi-layer app; the smaller pair counts half. */
    deepCodeBytes: 150_000,
    deepCommits: 100,
    halfDeepCommits: 50,
    /** Repos below this weight don't add to integration breadth. */
    breadthMinWeight: 0.5,
    /** A target repo needs this many stars for a merged PR to count fully (else 0.3, all such together at most 1). */
    externalPrMinStars: 5,
    /** Authored commits this long before the last push that prove a long-lived project. */
    lifespanEarlyCommits: 3,
    /** Releases, or this many tags, mark a maintained repo; so do this many closed issues. */
    maintenanceTags: 2,
    maintenanceClosedIssues: 3,
    /** Share of descriptive commit messages that earns full points, and the sample size judged fully. */
    descriptiveShare: 0.8,
    commitSample: 10,
  },
} as const;

export type ScoringTarget = keyof typeof SCORING_CONFIG.targets;

/** Authored commits must reach back this far before the last push for a project to count as long-lived. */
export const LIFESPAN_DAYS = 90;

/**
 * Diminishing returns: 1 − e^(−k·v/T), normalized so it reaches 1 at
 * `fullAt` × target and capped there. With k = 1: half the target earns
 * ~0.51, the target ~0.81, 1.5× the target 1.
 */
export function curve(value: number, target: number): number {
  if (!(value > 0) || !(target > 0)) return 0;
  const { k, fullAt } = SCORING_CONFIG.curve;
  return Math.min(1, (1 - Math.exp((-k * value) / target)) / (1 - Math.exp(-k * fullAt)));
}

/** `curve` against a named target from SCORING_CONFIG. */
export function toward(value: number, target: ScoringTarget): number {
  return curve(value, SCORING_CONFIG.targets[target]);
}
