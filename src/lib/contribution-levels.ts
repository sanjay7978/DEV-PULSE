/**
 * GitHub-style contribution levels for a strip of the calendar. Pure: the
 * report's `activity.days` in, columns of weeks out. Levels are 0 (none) to 4,
 * split by quartiles of the non-zero days, the way GitHub shades its graph.
 */

export type Level = 0 | 1 | 2 | 3 | 4;

export function levelThresholds(days: number[]): [number, number, number] {
  const active = days.filter((count) => count > 0).sort((a, b) => a - b);
  if (active.length === 0) return [1, 1, 1];
  const at = (q: number) => active[Math.min(active.length - 1, Math.floor(q * active.length))];
  return [at(0.25), at(0.5), at(0.75)];
}

export function levelOf(count: number, [q1, q2, q3]: [number, number, number]): Level {
  if (count <= 0) return 0;
  if (count <= q1) return 1;
  if (count <= q2) return 2;
  if (count <= q3) return 3;
  return 4;
}

/** The last `weeks` full weeks (7 days each, oldest first), as columns of levels. Short calendars are padded with empty days at the start. */
export function contributionWeeks(days: number[], weeks: number): Level[][] {
  const length = weeks * 7;
  const recent = days.slice(-length);
  const padded = [...Array<number>(Math.max(0, length - recent.length)).fill(0), ...recent];
  const thresholds = levelThresholds(recent);
  const columns: Level[][] = [];
  for (let week = 0; week < weeks; week++) {
    columns.push(padded.slice(week * 7, week * 7 + 7).map((count) => levelOf(count, thresholds)));
  }
  return columns;
}
