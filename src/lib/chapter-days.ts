import { type Level, levelOf, levelThresholds } from "@/lib/contribution-levels";
import type { Chapter } from "@/lib/origin-story";

/**
 * The days around a chapter, cut out of the real calendar: what settles into
 * the timeline beside it. Pure. Null when the calendar doesn't reach it.
 */

/** Five weeks to a row. */
export const STRIP_COLUMNS = 35;
const DAY_MS = 86_400_000;

export interface StripDay {
  /** Position in the year's calendar, 0 = its first day. */
  index: number;
  level: Level;
  /** One of the days the chapter is about. */
  covered: boolean;
}

export interface ChapterStrip {
  from: string;
  to: string;
  days: StripDay[];
}

const dayNumber = (date: string) => Math.round(Date.parse(`${date}T00:00:00Z`) / DAY_MS);
const isoDay = (day: number) => new Date(day * DAY_MS).toISOString().slice(0, 10);

export function chapterStrip(covers: Chapter["covers"], calendar: { days: number[]; from: string }): ChapterStrip | null {
  if (!covers || calendar.days.length === 0) return null;
  const origin = dayNumber(calendar.from);
  const last = calendar.days.length - 1;
  const first = Math.max(0, dayNumber(covers.from) - origin);
  const end = Math.min(last, dayNumber(covers.to) - origin);
  if (first > end) return null;
  const length = end - first + 1;
  // Whole rows, with the covered days in the middle unless the calendar ends first.
  const size = Math.min(calendar.days.length, Math.ceil(length / STRIP_COLUMNS) * STRIP_COLUMNS);
  const start = Math.max(0, Math.min(last + 1 - size, first - Math.floor((size - length) / 2)));
  const thresholds = levelThresholds(calendar.days);
  const days = calendar.days.slice(start, start + size).map((count, offset) => ({ index: start + offset, level: levelOf(count, thresholds), covered: start + offset >= first && start + offset <= end }));
  return { from: isoDay(origin + start), to: isoDay(origin + start + size - 1), days };
}
