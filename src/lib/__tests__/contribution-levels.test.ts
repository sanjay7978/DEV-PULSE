import { describe, expect, it } from "vitest";
import { contributionCalendar, contributionWeeks, levelOf, levelThresholds } from "@/lib/contribution-levels";

describe("contribution levels", () => {
  it("shades by quartiles of active days, zero stays empty", () => {
    const thresholds = levelThresholds([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(levelOf(0, thresholds)).toBe(0);
    expect(levelOf(1, thresholds)).toBe(1);
    expect(levelOf(8, thresholds)).toBe(4);
  });

  it("returns full weeks, newest last, padded at the start", () => {
    const weeks = contributionWeeks([5, 5, 5], 2);
    expect(weeks).toHaveLength(2);
    expect(weeks.every((week) => week.length === 7)).toBe(true);
    expect(weeks[0].every((level) => level === 0)).toBe(true);
    expect(weeks[1].slice(-3).every((level) => level > 0)).toBe(true);
  });

  it("handles an empty calendar", () => {
    expect(contributionWeeks([], 3).flat().every((level) => level === 0)).toBe(true);
  });
});

describe("contribution calendar", () => {
  // 2026-10-15 is a Thursday.
  const activity = { from: "2025-10-15", to: "2026-10-15", days: Array.from({ length: 366 }, (_, index) => (index % 3 === 0 ? index % 7 : 0)) };

  it("lays weeks out Sunday first and ends on the last day", () => {
    const calendar = contributionCalendar(activity);
    expect(calendar.weeks).toHaveLength(53);
    const last = calendar.weeks[52];
    expect(last[0]?.date).toBe("2026-10-11");
    expect(last[4]?.date).toBe("2026-10-15");
    expect(last[5]).toBeNull();
    expect(last[4]?.count).toBe(activity.days[365]);
  });

  it("counts only the days it shows, and labels months", () => {
    const calendar = contributionCalendar(activity);
    const cells = calendar.weeks.flat().filter((cell) => cell !== null);
    expect(calendar.total).toBe(cells.reduce((sum, cell) => sum + cell.count, 0));
    expect(calendar.months.map((month) => month.label)).toContain("Oct");
    expect(calendar.months.every((month, index) => index === 0 || month.column > calendar.months[index - 1].column)).toBe(true);
    expect(cells.every((cell) => (cell.count === 0) === (cell.level === 0))).toBe(true);
  });

  it("leaves days before a short calendar empty", () => {
    const calendar = contributionCalendar({ to: "2026-10-15", days: [1, 2, 3] });
    const cells = calendar.weeks.flat().filter((cell) => cell !== null);
    expect(cells.map((cell) => cell.date)).toEqual(["2026-10-13", "2026-10-14", "2026-10-15"]);
    expect(calendar.total).toBe(6);
  });

  it("handles an empty calendar", () => {
    const calendar = contributionCalendar({ to: "2026-10-15", days: [] });
    expect(calendar.total).toBe(0);
    expect(calendar.weeks.flat().every((cell) => cell === null)).toBe(true);
  });
});
