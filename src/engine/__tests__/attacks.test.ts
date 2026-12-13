import { describe, expect, it } from "vitest";
import { analyzeProfile } from "../index";
import { ATTACK_PROFILES, NOW, profile, provenRepo, strongProfile, thinProfile } from "./fixtures";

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

  it("counts 12 renamed copies of the same tracked project once", () => {
    const copies = Array.from({ length: 12 }, (_, index) => provenRepo(`project-${index}`, { rootTreeOid: "tree-one" }));
    const one = score(profile(copies.slice(0, 1)));
    const repeated = score(profile(copies));
    expect(repeated.categories).toEqual(one.categories);
    expect(repeated.topRepos).toEqual(["project-0"]);
    const distinct = score(profile([...copies, provenRepo("other-project", { rootTreeOid: "tree-two" })]));
    expect(distinct.score).toBeGreaterThan(one.score);
  });

  it("deduplicates edited root trees when most inspected source is byte-identical", () => {
    const tree = Array.from({ length: 5 }, (_, index) => ({
      path: `src/module-${index}.ts`,
      size: 900,
      oid: `original-blob-${index}`,
    }));
    const original = provenRepo("original", { rootTreeOid: "original-root", tree });
    const edit = provenRepo("renamed-copy", {
      rootTreeOid: "edited-root",
      tree: tree.map((file, index) => index === 4 ? { ...file, oid: "changed-blob" } : file),
    });
    const baseline = score(profile([original]));
    const repeated = score(profile([edit, original]));
    expect(repeated.score).toBe(baseline.score);
    expect(repeated.repos.find(({ name }) => name === edit.name)).toMatchObject({
      weight: 0,
      reasons: [expect.stringContaining("Near-identical inspected source to original")],
    });

    const distinct = provenRepo("distinct", {
      rootTreeOid: "distinct-root",
      tree: tree.map((file, index) => index >= 3 ? { ...file, oid: `distinct-blob-${index}` } : file),
    });
    expect(score(profile([original, distinct])).topRepos).toHaveLength(2);
  });

  it("does not equate small shared templates or partially observed source trees", () => {
    const tree = Array.from({ length: 4 }, (_, index) => ({ path: `src/module-${index}.ts`, size: 100, oid: `blob-${index}` }));
    const original = provenRepo("original", { rootTreeOid: "first-root", tree });
    const variant = provenRepo("variant", { rootTreeOid: "second-root", tree });
    expect(score(profile([original, variant])).topRepos).toHaveLength(2);
    const unknown = tree.map(({ path, size }) => ({ path, size }));
    expect(score(profile([{ ...original, tree: unknown }, { ...variant, tree: unknown }])).topRepos).toHaveLength(2);
  });

  it("gives a one-day contribution burst the same activity credit as a single contribution", () => {
    const oneday = (count: number) => score(profile([], { contributions: [{ date: "2026-10-15", count }] }));
    expect(oneday(1_000).categories.find((category) => category.id === "activity")?.score)
      .toBe(oneday(1).categories.find((category) => category.id === "activity")?.score);
  });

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
