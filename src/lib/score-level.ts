/**
 * Score ranges. The words ("Developing", "Strong"…) are the scale human
 * raters use in `eval/score-labels`; nothing a visitor sees may use them until
 * those ratings show that the ranges match people's judgement. The score
 * measures public evidence, so a word like "Developing" says more than it
 * knows (`src/lib/__tests__/score-level.test.ts` enforces this). Dev card
 * rarity uses the ranges, by number.
 */

export const SCORE_LEVELS = [
  { id: "beginner", label: "Beginner", min: 0, max: 39 },
  { id: "developing", label: "Developing", min: 40, max: 59 },
  { id: "intermediate", label: "Intermediate", min: 60, max: 74 },
  { id: "strong", label: "Strong", min: 75, max: 89 },
  { id: "exceptional", label: "Exceptional", min: 90, max: 100 },
] as const;

export type ScoreLevel = (typeof SCORE_LEVELS)[number];
export type ScoreLevelId = ScoreLevel["id"];

/** The level for a score; out-of-range and fractional scores are clamped and rounded first. */
export function scoreLevel(score: number): ScoreLevel {
  const value = Number.isFinite(score) ? Math.max(0, Math.min(100, Math.round(score))) : 0;
  return SCORE_LEVELS.find((level) => value >= level.min && value <= level.max) ?? SCORE_LEVELS[0];
}

/** The level's position, 0 (Beginner) to 4 (Exceptional). */
export function levelIndex(score: number): number {
  return SCORE_LEVELS.indexOf(scoreLevel(score));
}

/** "Score 75–89", "Score 90+", "Score under 40". */
export function levelRange(level: ScoreLevel): string {
  if (level.min === 0) return `Score under ${level.max + 1}`;
  if (level.max === 100) return `Score ${level.min}+`;
  return `Score ${level.min}–${level.max}`;
}
