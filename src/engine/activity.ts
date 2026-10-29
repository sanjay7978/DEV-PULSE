import type { ActivityCalendar, ContributionDay } from "./types";

/** GitHub's calendar spans 53 weeks; anything older is dropped. */
export const MAX_ACTIVITY_DAYS = 371;

const DAY_MS = 86_400_000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function dayNumber(date: string): number {
  return Date.parse(`${date}T00:00:00Z`) / DAY_MS;
}

function isoDate(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

/**
 * The contribution calendar as one count per day, oldest first, with no gaps:
 * days are sorted, duplicates keep the larger count, missing days are 0, and
 * only the last MAX_ACTIVITY_DAYS (ending on the latest date) are kept.
 */
export function normalizeActivity(contributions: ContributionDay[] | null): ActivityCalendar | null {
  if (!contributions) return null;
  const counts = new Map<number, number>();
  for (const day of contributions) {
    if (!DATE.test(day.date) || !Number.isFinite(day.count)) continue;
    const key = dayNumber(day.date);
    if (!Number.isFinite(key)) continue;
    const count = Math.max(0, Math.round(day.count));
    counts.set(key, Math.max(counts.get(key) ?? 0, count));
  }
  if (counts.size === 0) return null;

  const last = Math.max(...counts.keys());
  const first = Math.max(Math.min(...counts.keys()), last - MAX_ACTIVITY_DAYS + 1);
  const days = Array.from({ length: last - first + 1 }, (_, index) => counts.get(first + index) ?? 0);
  return { from: isoDate(first), to: isoDate(last), days };
}
