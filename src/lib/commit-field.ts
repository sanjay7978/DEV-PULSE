/**
 * The biggest build's own picture when the repository has none: one square
 * per commit (or per N commits for very long histories). Pure. It is a count,
 * not a pattern: nothing in it stands for anything but the number.
 */

/** More squares than this stop being readable as squares. */
const MAX_SQUARES = 480;
const ROUND_UNITS = [1, 2, 5];

export interface CommitField {
  columns: number;
  /** Rows, the last one possibly not full. */
  rows: number;
  squares: number;
  /** Commits each square stands for. */
  unit: number;
}

export function commitField(commits: number): CommitField {
  let unit = 1;
  for (let power = 1; Math.ceil(commits / unit) > MAX_SQUARES; power *= 10) {
    unit = ROUND_UNITS.map((step) => step * power).find((step) => Math.ceil(commits / step) <= MAX_SQUARES) ?? power * 10;
  }
  const squares = Math.max(1, Math.ceil(commits / unit));
  // About twice as wide as tall.
  const columns = Math.min(squares, Math.max(8, Math.ceil(Math.sqrt(squares * 2))));
  return { columns, rows: Math.ceil(squares / columns), squares, unit };
}
