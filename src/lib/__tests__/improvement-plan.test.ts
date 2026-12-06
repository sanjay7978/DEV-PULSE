import { describe, expect, it } from "vitest";
import demoReport from "@/lib/__tests__/fixtures/sample-report.json";
import { improvementPlan } from "@/lib/improvement-plan";
import { type AnalysisResult, analysisResultSchema } from "@/lib/schemas";

const demo = analysisResultSchema.parse(demoReport);

function withSignals(update: (signal: AnalysisResult["scoring"]["categories"][number]["signals"][number]) => Partial<typeof signal>): AnalysisResult {
  return {
    ...demo,
    scoring: {
      ...demo.scoring,
      categories: demo.scoring.categories.map((category) => ({
        ...category,
        signals: category.signals.map((signal) => ({ ...signal, ...update(signal) })),
      })),
    },
  };
}

describe("improvementPlan", () => {
  it("orders actions by potential gain and caps the list", () => {
    const plan = improvementPlan(demo);
    expect(plan.length).toBeGreaterThan(0);
    expect(plan.length).toBeLessThanOrEqual(5);
    const gains = plan.map((action) => action.gain);
    expect(gains).toEqual([...gains].sort((a, b) => b - a));
    for (const action of plan) expect(action.gain).toBeGreaterThanOrEqual(0.5);
  });

  it("targets only counted original repos that lack the signal", () => {
    const counted = new Set(demo.repositories.filter((repo) => repo.classification === "original" && repo.weight >= 0.5).map((repo) => repo.name));
    for (const action of improvementPlan(demo)) {
      const signal = demo.scoring.categories.flatMap((category) => category.signals).find((item) => item.id === action.signalId);
      const covered = new Set(signal?.evidence.map((item) => item.repo));
      for (const repo of action.repos) {
        expect(counted.has(repo)).toBe(true);
        expect(covered.has(repo)).toBe(false);
      }
    }
  });

  it("never suggests a discounted repo", () => {
    const tutorial = demo.repositories[0].name;
    const report = {
      ...demo,
      repositories: demo.repositories.map((repo) => (repo.name === tutorial ? { ...repo, classification: "tutorial" as const, weight: 0.3 } : repo)),
    };
    for (const action of improvementPlan(report)) expect(action.repos).not.toContain(tutorial);
  });

  it("is empty for a profile with every signal maxed", () => {
    expect(improvementPlan(withSignals((signal) => ({ points: signal.maxPoints })))).toEqual([]);
  });

  it("suggests the biggest per-signal gap first", () => {
    const report = withSignals((signal) => ({ points: signal.id === "tests" ? 0 : signal.maxPoints, evidence: signal.id === "tests" ? [] : signal.evidence }));
    const [first, ...rest] = improvementPlan(report);
    expect(first).toMatchObject({ signalId: "tests", gain: 4, title: "Add automated tests" });
    expect(first.repos.length).toBeGreaterThan(0);
    expect(rest).toEqual([]);
  });

  it("names missing engineering areas", () => {
    const report = {
      ...withSignals((signal) => ({ points: signal.id === "categories" ? 6 : signal.maxPoints })),
      techByCategory: { ...demo.techByCategory, devops: [], testing: [] },
    };
    expect(improvementPlan(report)[0].detail).toContain("DevOps and testing");
  });

  it("points a profile without original work at publishing one", () => {
    const report = { ...demo, repositories: demo.repositories.map((repo) => ({ ...repo, classification: "fork" as const, weight: 0 })) };
    expect(improvementPlan(report)).toEqual([expect.objectContaining({ signalId: "original-work", repos: [] })]);
  });
});
