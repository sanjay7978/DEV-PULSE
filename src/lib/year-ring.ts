import { levelOf, levelThresholds } from "@/lib/contribution-levels";

/**
 * A year drawn as a ring: one ray per day, clockwise from the top, longer and
 * brighter with more contributions. Pure, and the same drawing on the
 * archetype card and in the share images. Every ray is a real day.
 */

/** The drawing's own coordinates: a square of this size around the centre. */
export const RING_SIZE = 200;
/** Radius left free in the middle, for an avatar or a number. */
export const RING_HOLE = 46;
const MAX_RADIUS = 98;
const EMPTY_LENGTH = 1.5;
const MIN_LENGTH = 7;

const round = (value: number) => Math.round(value * 100) / 100;

/** One SVG path per level, 0 (no contributions) to 4. */
export function yearRing(days: number[]): string[] {
  const paths = ["", "", "", "", ""];
  const max = Math.max(1, ...days);
  const thresholds = levelThresholds(days);
  days.forEach((count, index) => {
    const angle = (index / days.length) * 2 * Math.PI - Math.PI / 2;
    const length = count > 0 ? MIN_LENGTH + (MAX_RADIUS - RING_HOLE - 4 - MIN_LENGTH) * Math.sqrt(count / max) : EMPTY_LENGTH;
    const at = (radius: number) => `${round(RING_SIZE / 2 + radius * Math.cos(angle))} ${round(RING_SIZE / 2 + radius * Math.sin(angle))}`;
    paths[levelOf(count, thresholds)] += `M${at(RING_HOLE + 4)}L${at(RING_HOLE + 4 + length)}`;
  });
  return paths;
}
