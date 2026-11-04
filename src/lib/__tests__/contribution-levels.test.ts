import { describe, expect, it } from "vitest";
import { contributionWeeks, levelOf, levelThresholds } from "@/lib/contribution-levels";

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
