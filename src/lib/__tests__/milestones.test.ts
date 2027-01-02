import { describe, expect, it } from "vitest";
import demoReport from "@/lib/__tests__/fixtures/sample-report.json";
import { declares, milestonesSchema, techRule, wantedMilestones } from "@/lib/milestones";
import { milestoneTtl, MILESTONES_FAILED_TTL_MS, MILESTONES_TTL_MS, MILESTONES_UNKNOWN_TTL_MS } from "@/lib/milestones-cache";
import { analysisResultSchema } from "@/lib/schemas";

const demo = analysisResultSchema.parse(demoReport);

describe("wantedMilestones", () => {
  it("asks only for what own originals can be the first of", () => {
    const wants = new Map(wantedMilestones(demo).map((want) => [want.repo, want.keys]));
    expect(wants.get("kernel-log-root-cause-analyzer")).toEqual(["tech:pytest", "tests"]);
    expect(wants.get("DriveEase")).toEqual(expect.arrayContaining(["tests", "ci"]));
    expect(wants.has(demo.profile.username)).toBe(false);
    expect(wants.has("stripe_pricing_page")).toBe(false);
  });

  it("dates a workflow even when its checks don't pass today", () => {
    const project = { ...demo.projects[0], name: "flaky", classification: "original" as const, authoredShare: 1, technologies: ["GitHub Actions"], practices: { tests: false, ci: false } };
    const report = { ...demo, projects: [project], technologies: [{ name: "GitHub Actions", category: "devops" as const, strength: "strong" as const, repos: ["flaky"] }] };
    expect(wantedMilestones(report)).toEqual([{ repo: "flaky", keys: ["ci"] }]);
  });
});

describe("declares", () => {
  const react = techRule("tech:React")!;
  it("reads dependencies, never scripts or lookalikes", () => {
    expect(declares(react, "package.json", '{"devDependencies":{"react":"19"}}')).toBe(true);
    expect(declares(react, "package.json", '{"scripts":{"react":"x"},"dependencies":{"react-icons":"5"}}')).toBe(false);
    expect(declares(react, "package.json", "not json")).toBe(false);
    expect(declares(techRule("tech:pytest")!, "requirements.txt", "# pytest\nflask\npytest==9.1\n")).toBe(true);
  });
});

describe("cache lifetimes", () => {
  const event = { date: "2026-06-22", commit: "a".repeat(40) };
  it("keeps answers, retries unknowns and failures sooner", () => {
    expect(milestoneTtl({ tests: event }, [])).toBe(MILESTONES_TTL_MS);
    expect(milestoneTtl({ tests: event, ci: null }, [])).toBe(MILESTONES_UNKNOWN_TTL_MS);
    expect(milestoneTtl({ tests: event }, ["ci"])).toBe(MILESTONES_FAILED_TTL_MS);
  });
  it("refuses malformed dates", () => {
    expect(milestonesSchema.safeParse({ repo: { tests: { ...event, date: "June 22" } } }).success).toBe(false);
  });
});
