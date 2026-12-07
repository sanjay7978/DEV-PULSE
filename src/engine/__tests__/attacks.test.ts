import { describe, expect, it } from "vitest";
import { analyzeProfile } from "../index";
import { ATTACK_PROFILES, NOW, provenRepo, strongProfile, thinProfile } from "./fixtures";

const score = (input: ReturnType<typeof thinProfile>) => analyzeProfile(input, NOW);
const baseline = score(thinProfile()).score;
/** What adding one proven, documented, released project to the baseline is worth. */
const oneRealProject = score(thinProfile([...thinProfile().repos, provenRepo("real-project", { releases: 1, earlyAuthoredCommits: 10 })])).score - baseline;

describe("adversarial profiles", () => {
  it("the thin baseline they build on is a beginner's profile", () => {
    expect(baseline).toBeLessThan(30);
    expect(oneRealProject).toBeGreaterThanOrEqual(10);
  });

  it("stuffed READMEs earn README points only, never a technology", () => {
    const stuffed = score(ATTACK_PROFILES.stuffedReadmes());
    const base = score(thinProfile());
    const changed = stuffed.categories.flatMap((category) => category.signals).filter((signal) => {
      const before = base.categories.flatMap((category) => category.signals).find((item) => item.id === signal.id);
      return before?.points !== signal.points;
    });
    expect(changed.map((signal) => signal.id)).toEqual(["readme-coverage"]);
  });

  for (const [name, build] of Object.entries(ATTACK_PROFILES)) {
    it(`${name} scores under 30 and barely moves the baseline`, () => {
      const result = score(build());
      expect(result.score, name).toBeLessThan(30);
      // No trick is worth more than one real project: all discounted repos together count
      // as at most one full repo, and a real README still earns README points.
      expect(result.score - baseline, name).toBeLessThanOrEqual(oneRealProject);
    });
  }

  it("a genuinely strong profile scores 75+", () => {
    expect(score(strongProfile()).score).toBeGreaterThanOrEqual(75);
  });

  it("says why each attack failed", () => {
    const signals = (input: ReturnType<typeof thinProfile>) => score(input).categories.flatMap((category) => category.signals);
    const of = (input: ReturnType<typeof thinProfile>, id: string) => signals(input).find((signal) => signal.id === id)!;
    expect(of(ATTACK_PROFILES.emptyTests(), "tests").points).toBe(0);
    expect(of(ATTACK_PROFILES.failingCi(), "ci").notes?.[0].detail).toMatch(/Latest run failed/);
    expect(score(ATTACK_PROFILES.stuffedReadmes()).techByCategory.devops).toEqual([]);
    expect(score(ATTACK_PROFILES.bulkUpload()).repos[0].reasons[0]).toMatch(/bulk upload/);
    expect(score(ATTACK_PROFILES.tutorials()).repoStats.tutorial).toBe(15);
    expect(score(ATTACK_PROFILES.forks()).repoStats.forks).toBe(20);
  });
});
