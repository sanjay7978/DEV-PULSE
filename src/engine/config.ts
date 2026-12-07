/**
 * Every target and threshold the score uses, in one place. A target is the
 * amount of evidence that earns about 80% of a signal's points; the curve
 * reaches full points at `fullAt` × target. Changing any value changes
 * results: bump SCORING_VERSION in index.ts.
 */
export const SCORING_CONFIG = {
  curve: {
    /** Steepness of 1 − e^(−k·v/T). Higher k pays more for the first few repos. */
    k: 1,
    /** Full points at this multiple of the target. */
    fullAt: 1.5,
  },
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
    /** Repos combining 3+ capabilities (2 count half). */
    multiLayer: 5,
    /** Distinct capabilities (auth, database, realtime…) across repos. */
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
    tests: 4,
    ci: 4,
    typed: 4,
    containers: 2,
  },
  /** Engineering areas covered, out of the six in TECH_CATEGORIES; a share, so it stays linear. */
  engineeringAreas: 6,
  thresholds: {
    readmeChars: 300,
    docsHeadings: 3,
    describedChars: 15,
    substantialCodeBytes: 40_000,
    /** Repos below this weight don't add to integration breadth. */
    breadthMinWeight: 0.5,
  },
} as const;

export type ScoringTarget = keyof typeof SCORING_CONFIG.targets;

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
