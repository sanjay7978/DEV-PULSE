import { describe, expect, it } from "vitest";
import demoReport from "@/lib/__tests__/fixtures/sample-report.json";
import { analysisResultSchema } from "@/lib/schemas";
import { ownOriginals } from "@/lib/own-projects";
import { currentStreak, longestStreak, pickSlides, WRAPPED_DAYS, weekdayIndex, wrappedStats, type WrappedReport } from "@/lib/wrapped";

const demo = analysisResultSchema.parse(demoReport);

/** A report with a calendar ending on `to`, built from day offsets → counts. */
function withCalendar(to: string, counts: Record<number, number>, length = 365, overrides: Partial<WrappedReport> = {}): WrappedReport {
  const days = Array.from({ length }, (_, index) => counts[index] ?? 0);
  const from = new Date(Date.parse(`${to}T00:00:00Z`) - (length - 1) * 86_400_000).toISOString().slice(0, 10);
  return { ...demo, activity: { from, to, days }, ...overrides };
}

describe("streaks", () => {
  it("finds the longest run with its dates, across a year boundary", () => {
    // 2025-12-30 … 2026-01-02
    expect(longestStreak([0, 1, 1, 1, 1, 0, 1], "2025-12-29")).toEqual({ length: 4, start: "2025-12-30", end: "2026-01-02" });
    expect(longestStreak([0, 0], "2026-01-01")).toBeNull();
  });

  it("prefers the most recent of two equal runs", () => {
    expect(longestStreak([1, 1, 0, 1, 1], "2026-03-01")).toEqual({ length: 2, start: "2026-03-04", end: "2026-03-05" });
  });

  it("keeps a streak alive when only the last day is empty", () => {
    expect(currentStreak([0, 1, 1, 1])).toBe(3);
    expect(currentStreak([1, 1, 1, 0])).toBe(3);
    expect(currentStreak([1, 1, 0, 0])).toBe(0);
  });
});

describe("wrappedStats", () => {
  it("anchors the window to the calendar's last day, not the clock", () => {
    const stats = wrappedStats(withCalendar("2026-10-15", { 364: 3 }, 371));
    expect(stats.days).toHaveLength(WRAPPED_DAYS);
    expect(stats.to).toBe("2026-10-15");
    expect(stats.from).toBe("2025-10-16");
    expect(stats.total).toBe(3);
  });

  it("totals weekdays and months, and picks the first of tied best days", () => {
    // 2026-03-02 is a Monday.
    expect(weekdayIndex("2026-03-02")).toBe(0);
    const stats = wrappedStats(withCalendar("2026-03-08", { 0: 4, 1: 1, 2: 4, 6: 2 }, 7));
    expect(stats.weekdays).toEqual([4, 1, 4, 0, 0, 0, 2]);
    expect(stats.busiestWeekday).toBe(0);
    expect(stats.bestDay).toEqual({ date: "2026-03-02", count: 4 });
    expect(stats.months).toEqual([{ key: "2026-03", label: "Mar", name: "March", total: 11 }]);
    expect(stats.weekendShare).toBeCloseTo(2 / 11);
  });

  it("uses the inspected projects for new projects and the project of the year", () => {
    const stats = wrappedStats(demo);
    for (const project of stats.newProjects) expect(project.createdAt.slice(0, 10) >= (stats.from as string)).toBe(true);
    expect(stats.projectOfYear).not.toBeNull();
    // The profile README repo is never a project.
    expect(stats.projectOfYear?.name).not.toBe("sanjay7978");
    expect(stats.newProjects.map((project) => project.name)).not.toContain("sanjay7978");
    // The page shows these next to the timeline, so both count only the developer's own originals.
    const own = ownOriginals(demo).map((project) => project.name);
    for (const project of stats.newProjects) expect(own).toContain(project.name);
    expect(demo.projects.map((project) => project.name)).toContain(stats.projectOfYear?.name);
  });

  it("works without a calendar", () => {
    const stats = wrappedStats({ ...demo, activity: null });
    expect(stats).toMatchObject({ from: null, to: null, total: 0, activeDays: 0, longestStreak: null, bestDay: null });
    expect(pickSlides(stats)).not.toContain("total");
    expect(pickSlides(stats)).toContain("archetype");
  });
});

describe("pickSlides", () => {
  it("skips the slides a quiet year has nothing to say on", () => {
    const quiet = wrappedStats(withCalendar("2026-06-30", { 10: 1, 200: 2 }, 365, { projects: [], languageShare: {} }));
    expect(pickSlides(quiet)).toEqual(["intro", "total", "archetype", "card"]);
  });

  it("tells the full story for a busy year", () => {
    const counts = Object.fromEntries(Array.from({ length: 365 }, (_, index) => [index, index % 7 === 0 ? 0 : 1 + (index % 5)]));
    const busy = wrappedStats(withCalendar("2026-10-15", counts));
    expect(pickSlides(busy)).toEqual(expect.arrayContaining(["intro", "total", "streak", "rhythm", "peak", "languages", "archetype", "card"]));
  });
});

describe("archetypes", () => {
  const archetype = (counts: Record<number, number>, overrides: Partial<WrappedReport> = {}) =>
    wrappedStats(withCalendar("2026-06-28", counts, 365, { projects: [], languageShare: {}, ...overrides })).archetype;

  it("calls a 14-day streak a Marathoner", () => {
    const counts = Object.fromEntries(Array.from({ length: 14 }, (_, index) => [100 + index, 1]));
    expect(archetype(counts)).toMatchObject({ id: "marathoner", evidence: expect.stringContaining("14-day streak") });
  });

  it("does not make one huge day a Marathoner", () => {
    expect(archetype({ 50: 500, 120: 1, 200: 1, 250: 1, 300: 1 }).id).toBe("sprinter");
  });

  it("finds Weekend Warriors", () => {
    // 2026-06-28 (offset 364) is a Sunday; offsets 363 and 364 are the weekend.
    const counts: Record<number, number> = { 363: 10, 364: 10, 360: 2, 359: 2, 358: 2, 357: 2, 356: 2 };
    expect(archetype(counts)).toMatchObject({ id: "weekend-warrior", evidence: expect.stringContaining("Saturday or Sunday") });
  });

  it("finds Craftspeople and Polyglots, and falls back to Steady Builders", () => {
    const steady = Object.fromEntries(Array.from({ length: 30 }, (_, index) => [index * 12 + (index % 2), 1]));
    const project = demo.projects[0];
    const crafted = [
      { ...project, name: "a", classification: "original" as const, practices: { tests: true, ci: false } },
      { ...project, name: "b", classification: "original" as const, practices: { tests: false, ci: false } },
    ];
    expect(archetype(steady, { projects: crafted })).toMatchObject({ id: "craftsperson", evidence: "1 of your 2 projects has tests or CI." });
    const languageShare = { Python: 40, TypeScript: 30, Go: 20, Rust: 10 };
    const technologies = Object.keys(languageShare).map((name) => ({ name, category: "language" as const, strength: "strong" as const, repos: [] }));
    expect(archetype(steady, { languageShare, technologies }).id).toBe("polyglot");
    expect(archetype(steady)).toMatchObject({ id: "steady-builder", evidence: expect.stringContaining("30 active days") });
  });

  it("calls an empty calendar a quiet year, not a fake archetype", () => {
    expect(archetype({})).toMatchObject({ id: "quiet", evidence: expect.stringContaining("Private work") });
    expect(wrappedStats({ ...demo, activity: null }).archetype.id).toBe("quiet");
  });
});
