import { describe, expect, it } from "vitest";
import demoReport from "@/lib/__tests__/fixtures/sample-report.json";
import { ACHIEVEMENTS, achievements, achievementSummary, earnedKeys, newlyUnlocked, tierFor } from "@/lib/achievements";
import { analysisResultSchema } from "@/lib/schemas";

const demo = analysisResultSchema.parse(demoReport);
const byId = (report: Parameters<typeof achievements>[0]) => new Map(achievements(report).map((result) => [result.id, result]));

describe("tiers", () => {
  it("unlocks exactly at each threshold", () => {
    expect(tierFor(0, [1, 3, 5, 8])).toBe(0);
    expect(tierFor(1, [1, 3, 5, 8])).toBe(1);
    expect(tierFor(2, [1, 3, 5, 8])).toBe(1);
    expect(tierFor(3, [1, 3, 5, 8])).toBe(2);
    expect(tierFor(5, [1, 3, 5, 8])).toBe(3);
    expect(tierFor(7, [1, 3, 5, 8])).toBe(3);
    expect(tierFor(8, [1, 3, 5, 8])).toBe(4);
  });

  it("has unique ids and rising thresholds", () => {
    expect(new Set(ACHIEVEMENTS.map((definition) => definition.id)).size).toBe(ACHIEVEMENTS.length);
    for (const { thresholds } of ACHIEVEMENTS) expect(thresholds.every((value, index) => index === 0 || value > thresholds[index - 1])).toBe(true);
  });
});

describe("achievements on the sample report", () => {
  const results = byId(demo);

  it("measures from the report", () => {
    const originals = demo.projects.filter((project) => project.classification === "original" && (project.authoredShare ?? 1) >= 0.75);
    expect(results.get("creator")!.value).toBe(originals.length);
    expect(results.get("test-pilot")!.value).toBe(originals.filter((project) => project.practices.tests).length);
    expect(results.get("type-safe")!.value).toBe(Math.round(demo.languageShare.TypeScript ?? 0));
    expect(results.get("proven")!.tier).toBe(demo.score >= 95 ? 4 : demo.score >= 85 ? 3 : demo.score >= 75 ? 2 : demo.score >= 60 ? 1 : 0);
  });

  it("gives a next step until Gold, and progress between 0 and 1", () => {
    for (const result of results.values()) {
      expect(result.progress).toBeGreaterThanOrEqual(0);
      expect(result.progress).toBeLessThanOrEqual(1);
      if (result.tier < 4) expect(result.nextStep).toMatch(/to reach (Bronze|Silver|Gold|Platinum)\.$/);
      else expect(result.nextStep).toBeNull();
    }
  });

  it("adds up points and levels", () => {
    const list = [...results.values()];
    const summary = achievementSummary(list);
    expect(summary.points).toBe(list.reduce((sum, result) => sum + result.tier, 0));
    expect(summary.maxPoints).toBe(ACHIEVEMENTS.length * 4);
    expect(summary.tiers.bronze + summary.tiers.silver + summary.tiers.gold + summary.tiers.platinum).toBe(summary.unlocked);
    expect(summary.level).toBeTruthy();
  });
});

describe("only real work counts", () => {
  const fake = (name: string, classification: "fork" | "tutorial" | "low-authorship" | "original", authoredShare: number | null) => ({
    name,
    url: `https://github.com/x/${name}`,
    description: null,
    topics: [],
    createdAt: "2025-01-01T00:00:00Z",
    pushedAt: "2026-10-01T00:00:00Z",
    classification,
    commits: 900,
    authoredShare,
    technologies: ["PyTorch"],
    practices: { tests: true, ci: true },
  });

  it("ignores forks, tutorials and repos mostly written by others", () => {
    const padded = { ...demo, projects: [...demo.projects, fake("big-fork", "fork", 1), fake("course", "tutorial", 1), fake("team", "low-authorship", 0.1), fake("borrowed", "original", 0.2)] };
    const before = byId(demo);
    const after = byId(padded);
    for (const id of ["test-pilot", "pipeline-keeper", "battle-tested", "production-grade", "creator", "deep-work", "committed", "solo-author", "long-haul", "stargazer", "forked", "fresh-builds"]) {
      expect(after.get(id)!.value).toBe(before.get(id)!.value);
    }
  });

  it("ignores README-only technologies", () => {
    const stuffed = {
      ...demo,
      technologies: [...demo.technologies, ...["Kubernetes", "PyTorch", "TensorFlow", "Terraform"].map((name) => ({ name, category: "ai" as const, strength: "weak" as const, repos: ["a", "b", "c"] }))],
    };
    expect(byId(stuffed).get("stack-builder")!.value).toBe(byId(demo).get("stack-builder")!.value);
    expect(byId(stuffed).get("ai-builder")!.value).toBe(byId(demo).get("ai-builder")!.value);
    expect(byId(stuffed).get("full-stack")!.value).toBe(byId(demo).get("full-stack")!.value);
  });

  it("doesn't count stars and forks on repos that aren't yours", () => {
    const famous = { ...demo, repositories: [...demo.repositories, { ...demo.repositories[0], name: "famous-fork", classification: "fork" as const, stars: 50_000, forks: 9_000 }] };
    expect(byId(famous).get("stargazer")!.value).toBe(byId(demo).get("stargazer")!.value);
    expect(byId(famous).get("forked")!.value).toBe(byId(demo).get("forked")!.value);
  });

  it("is hard: the sample profile has no Platinum and only a few Golds", () => {
    const summary = achievementSummary(achievements(demo));
    expect(summary.tiers.platinum).toBe(0);
    expect(summary.tiers.gold).toBeLessThanOrEqual(4);
    expect(summary.points).toBeLessThan(summary.maxPoints / 2);
  });

  it("gives an empty profile no badges", () => {
    const empty = { ...demo, score: 0, projects: [], repositories: [], technologies: [], languageShare: {}, activity: null, profile: { ...demo.profile, followers: 0 }, scoring: { ...demo.scoring, categories: demo.scoring.categories.map((category) => ({ ...category, score: 0, signals: category.signals.map((signal) => ({ ...signal, points: 0, evidence: [] })) })) } };
    expect(achievements(empty).every((result) => result.tier === 0)).toBe(true);
  });
});

describe("unlocking", () => {
  const results = achievements(demo);

  it("lists every tier up to the current one", () => {
    const keys = earnedKeys(results);
    expect(keys.length).toBe(achievementSummary(results).points);
  });

  it("only returns tiers not seen before, lowest tier first", () => {
    const keys = earnedKeys(results);
    expect(newlyUnlocked(keys, results)).toEqual([]);
    const fresh = newlyUnlocked([], results);
    expect(fresh.length).toBe(keys.length);
    expect(fresh.map((key) => Number(key.split(":")[1]))).toEqual([...fresh.map((key) => Number(key.split(":")[1]))].sort());
    expect(newlyUnlocked(keys.slice(1), results)).toEqual([keys[0]]);
  });
});
