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

export interface CalendarCell {
  /** YYYY-MM-DD. */
  date: string;
  count: number;
  level: Level;
}

export interface ContributionCalendar {
  /** Columns of 7 days, Sunday first, oldest first; null outside the data. */
  weeks: Array<Array<CalendarCell | null>>;
  /** A label at the first column of each month. */
  months: Array<{ column: number; label: string }>;
  total: number;
  from: string;
  to: string;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAY_MS = 86_400_000;
const isoDay = (time: number) => new Date(time).toISOString().slice(0, 10);

/**
 * The report's daily counts laid out the way GitHub draws its graph: one
 * column per week (Sunday to Saturday), the newest week last, ending on
 * `activity.to`. Dates come from the data, never the clock.
 */
export function contributionCalendar(activity: { to: string; days: number[] }, maxWeeks = 53): ContributionCalendar {
  const end = Date.parse(`${activity.to}T00:00:00Z`);
  const first = end - (activity.days.length - 1) * DAY_MS;
  const lastSunday = end - new Date(end).getUTCDay() * DAY_MS;
  const start = lastSunday - (maxWeeks - 1) * 7 * DAY_MS;
  const countOn = (time: number) => activity.days[Math.round((time - first) / DAY_MS)] ?? 0;

  const shown: number[] = [];
  for (let time = Math.max(start, first); time <= end; time += DAY_MS) shown.push(countOn(time));
  const thresholds = levelThresholds(shown);

  const weeks: ContributionCalendar["weeks"] = [];
  const months: ContributionCalendar["months"] = [];
  let previousMonth = -1;
  for (let column = 0; column < maxWeeks; column++) {
    const sunday = start + column * 7 * DAY_MS;
    const month = new Date(sunday).getUTCMonth();
    if (month !== previousMonth) {
      months.push({ column, label: MONTHS[month] });
      previousMonth = month;
    }
    const week: Array<CalendarCell | null> = [];
    for (let row = 0; row < 7; row++) {
      const time = sunday + row * DAY_MS;
      if (time < first || time > end) week.push(null);
      else {
        const count = countOn(time);
        week.push({ date: isoDay(time), count, level: levelOf(count, thresholds) });
      }
    }
    weeks.push(week);
  }
  // Like GitHub, drop a first label that would collide with the next one.
  if (months.length > 1 && months[1].column - months[0].column < 3) months.shift();

  return { weeks, months, total: shown.reduce((sum, count) => sum + count, 0), from: isoDay(Math.max(start, first)), to: activity.to };
}
