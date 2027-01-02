import { describe, expect, it } from "vitest";
import { chapterStrip, STRIP_COLUMNS } from "@/lib/chapter-days";

const calendar = { from: "2026-01-01", days: Array.from({ length: 365 }, (_, index) => (index % 3 === 0 ? 0 : (index % 5) + 1)) };
const covered = (strip: ReturnType<typeof chapterStrip>) => strip!.days.filter((day) => day.covered).map((day) => day.index);

describe("chapterStrip", () => {
  it("puts one day in the middle of five real weeks", () => {
    const strip = chapterStrip({ from: "2026-03-01", to: "2026-03-01" }, calendar)!;
    expect(strip.days).toHaveLength(STRIP_COLUMNS);
    expect(covered(strip)).toEqual([59]);
    expect(strip.days[17].index).toBe(59);
    expect([strip.from, strip.to]).toEqual(["2026-02-12", "2026-03-18"]);
  });
  it("covers a long stretch with whole rows", () => {
    const strip = chapterStrip({ from: "2026-03-01", to: "2026-04-09" }, calendar)!;
    expect(strip.days).toHaveLength(STRIP_COLUMNS * 2);
    expect(covered(strip)).toHaveLength(40);
  });
  it("stays inside the calendar at both ends", () => {
    expect(chapterStrip({ from: "2026-01-01", to: "2026-01-01" }, calendar)!.days[0].index).toBe(0);
    expect(chapterStrip({ from: "2026-12-31", to: "2026-12-31" }, calendar)!.days.at(-1)!.index).toBe(364);
    expect(covered(chapterStrip({ from: "2025-12-20", to: "2026-01-02" }, calendar))).toEqual([0, 1]);
  });
  it("never invents days: nothing outside the calendar, undated or without one", () => {
    expect(chapterStrip({ from: "2024-05-01", to: "2024-05-01" }, calendar)).toBeNull();
    expect(chapterStrip({ from: "2027-05-01", to: "2027-05-01" }, calendar)).toBeNull();
    expect(chapterStrip(null, calendar)).toBeNull();
    expect(chapterStrip({ from: "2026-03-01", to: "2026-03-01" }, { from: "2026-01-01", days: [] })).toBeNull();
  });
  it("shows a day without contributions as level 0, and a short calendar whole", () => {
    expect(chapterStrip({ from: "2026-01-01", to: "2026-01-01" }, calendar)!.days[0].level).toBe(0);
    expect(chapterStrip({ from: "2026-01-02", to: "2026-01-02" }, { from: "2026-01-01", days: [1, 2, 0] })!.days).toHaveLength(3);
  });
});
