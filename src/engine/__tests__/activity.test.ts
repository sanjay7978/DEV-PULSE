import { describe, expect, it } from "vitest";
import { MAX_ACTIVITY_DAYS, normalizeActivity } from "../activity";

describe("normalizeActivity", () => {
  it("sorts days, fills gaps with zero and keeps the larger duplicate", () => {
    const activity = normalizeActivity([
      { date: "2026-03-03", count: 2 },
      { date: "2026-03-01", count: 1 },
      { date: "2026-03-03", count: 5 },
    ]);
    expect(activity).toEqual({ from: "2026-03-01", to: "2026-03-03", days: [1, 0, 5] });
  });

  it("crosses month and year boundaries", () => {
    const activity = normalizeActivity([
      { date: "2025-12-31", count: 1 },
      { date: "2026-01-01", count: 2 },
    ]);
    expect(activity).toEqual({ from: "2025-12-31", to: "2026-01-01", days: [1, 2] });
  });

  it("keeps only the last 371 days", () => {
    const start = Date.UTC(2025, 0, 1);
    const days = Array.from({ length: 400 }, (_, index) => ({ date: new Date(start + index * 86_400_000).toISOString().slice(0, 10), count: 1 }));
    const activity = normalizeActivity(days);
    expect(activity?.days).toHaveLength(MAX_ACTIVITY_DAYS);
    expect(activity?.to).toBe(days[399].date);
    expect(activity?.from).toBe(days[400 - MAX_ACTIVITY_DAYS].date);
  });

  it("returns null without a calendar and ignores malformed days", () => {
    expect(normalizeActivity(null)).toBeNull();
    expect(normalizeActivity([])).toBeNull();
    expect(normalizeActivity([{ date: "yesterday", count: 3 }])).toBeNull();
    expect(normalizeActivity([{ date: "2026-01-02", count: -4 }])).toEqual({ from: "2026-01-02", to: "2026-01-02", days: [0] });
  });
});
