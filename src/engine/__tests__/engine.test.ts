import { describe, expect, it } from "vitest";
import { analyzeProfile, CATEGORY_MAX, type EngineResult, SCORING_CONFIG, SCORING_VERSION } from "../index";
import { GOOD_README, maximalProfile, NOW, profile, provenRepo, repo, strongProfile, strongRepo, weeklyContributions } from "./fixtures";

const categoryScore = (result: EngineResult, id: string) => result.categories.find((item) => item.id === id)?.score ?? -1;

describe("analyzeProfile — structure", () => {
  const result = analyzeProfile(
    profile([provenRepo("inventory-service"), provenRepo("billing-api")], { contributions: weeklyContributions(40) }),
    NOW,
  );

  it("returns six categories whose maxima sum to 100", () => {
    expect(result.categories.map((item) => item.id)).toEqual(Object.keys(CATEGORY_MAX));
    expect(result.categories.reduce((sum, item) => sum + item.max, 0)).toBe(100);
  });

  it("total equals the sum of category scores, and each category is within its cap", () => {
    expect(result.score).toBe(result.categories.reduce((sum, item) => sum + item.score, 0));
    for (const item of result.categories) {
      expect(item.score).toBeGreaterThanOrEqual(0);
      expect(item.score).toBeLessThanOrEqual(item.max);
    }
  });

  it("backs every awarded signal with evidence", () => {
    for (const item of result.categories) {
      for (const signal of item.signals) {
        if (signal.points > 0) expect(signal.evidence.length, `${item.id}/${signal.id}`).toBeGreaterThan(0);
        expect(signal.points).toBeLessThanOrEqual(signal.maxPoints);
      }
    }
  });

  it("reports how many eligible repositories were inspected and source sampled", () => {
    const sampled = provenRepo("sampled");
    const metadataOnly = repo({ name: "metadata-only", rootEntries: null });
    const inspected = strongRepo("inspected");
    const fork = provenRepo("fork", { isFork: true });
    const result = analyzeProfile(profile([sampled, metadataOnly, inspected, fork], { contributions: null }), NOW);
    expect(result.evidenceCoverage).toMatchObject({
      eligibleRepositories: 3,
      inspectedRepositories: 2,
      sourceSampledRepositories: 1,
      calendarAvailable: false,
    });
    expect(result.evidenceCoverage.unverifiedDependencies).toBeGreaterThan(0);
  });

  it("stamps the scoring version", () => {
    expect(result.version).toBe(SCORING_VERSION);
  });

  it("doesn't call two good projects strong", () => {
    expect(result.score).toBeGreaterThanOrEqual(40);
    expect(result.score).toBeLessThan(75);
  });

  it("can reach the full 100: every signal has an attainable maximum", () => {
    const result = analyzeProfile(maximalProfile(), NOW);
    expect(result.categories.map((item) => [item.id, item.score])).toEqual(result.categories.map((item) => [item.id, item.max]));
    expect(result.score).toBe(100);
  });

  it("scores a genuinely strong profile as strong", () => {
    expect(analyzeProfile(strongProfile(), NOW).score).toBeGreaterThanOrEqual(75);
  });
});

describe("analyzeProfile — determinism", () => {
  it("is independent of repo input order", () => {
    const repos = [strongRepo("a-app"), repo({ name: "b-lib" }), strongRepo("c-api")];
    const forward = analyzeProfile(profile(repos), NOW);
    const reversed = analyzeProfile(profile([...repos].reverse()), NOW);
    expect(reversed).toEqual(forward);
  });

  it("returns identical results for identical input", () => {
    const input = profile([strongRepo("x")], { contributions: weeklyContributions(10) });
    expect(analyzeProfile(input, NOW)).toEqual(analyzeProfile(structuredClone(input), NOW));
  });
});

describe("analyzeProfile — resistance to gaming", () => {
  it("awards no complexity for a keyword-stuffed README", () => {
    const stuffed = repo({
      name: "my-app",
      files: {
        readme: `${GOOD_README}\n\nauth oauth jwt stripe payments websocket realtime rbac file upload graphql kubernetes docker AWS LangChain OpenAI`,
      },
    });
    const result = analyzeProfile(profile([stuffed]), NOW);
    expect(categoryScore(result, "projectComplexity")).toBeLessThanOrEqual(2);
    expect(result.techByCategory.ai).toEqual([]);
    expect(result.techByCategory.devops).toEqual([]);
  });

  it("gives 30 empty repositories nothing", () => {
    const empties = Array.from({ length: 30 }, (_, index) => repo({ name: `empty-${index}`, isEmpty: true, pushedAt: NOW.toISOString() }));
    const result = analyzeProfile(profile(empties), NOW);
    expect(result.score).toBe(0);
    expect(result.repoStats.empty).toBe(30);
  });

  it("gives a forks-only profile nothing", () => {
    const forks = Array.from({ length: 10 }, (_, index) => strongRepo(`fork-${index}`, { isFork: true }));
    expect(analyzeProfile(profile(forks), NOW).score).toBe(0);
  });

  it("scores ten tutorial clones well below two real projects", () => {
    const clones = Array.from({ length: 10 }, (_, index) => strongRepo(`netflix-clone-${index}`));
    const real = [strongRepo("inventory-service"), strongRepo("billing-api")];
    const cloneScore = analyzeProfile(profile(clones), NOW).score;
    const realScore = analyzeProfile(profile(real), NOW).score;
    expect(cloneScore).toBeLessThan(realScore);
  });

  it("has diminishing returns: 50 copies of a good repo don't beat 1.5× the largest target by much", () => {
    const few = analyzeProfile(profile(Array.from({ length: 12 }, (_, index) => strongRepo(`svc-${index}`))), NOW).score;
    const many = analyzeProfile(profile(Array.from({ length: 50 }, (_, index) => strongRepo(`svc-${index}`))), NOW).score;
    expect(many - few).toBeLessThanOrEqual(3);
  });

  it("caps what stars can add (no star-farming)", () => {
    const plain = analyzeProfile(profile([strongRepo("app")]), NOW).score;
    const starred = analyzeProfile(profile([strongRepo("app", { stars: 50_000, forks: 9_000 })]), NOW).score;
    expect(starred - plain).toBeLessThanOrEqual(SCORING_CONFIG.points.collaboration.reach);
  });
});

describe("analyzeProfile — activity", () => {
  it("rewards consistency over the last year", () => {
    const repos = [strongRepo("app")];
    const sporadic = analyzeProfile(profile(repos, { contributions: weeklyContributions(3) }), NOW);
    const steady = analyzeProfile(profile(repos, { contributions: weeklyContributions(40) }), NOW);
    expect(categoryScore(steady, "activity")).toBeGreaterThan(categoryScore(sporadic, "activity"));
  });

  it("falls back to push months when the contribution calendar is unavailable", () => {
    const result = analyzeProfile(profile([strongRepo("app")], { contributions: null }), NOW);
    const consistency = result.categories.find((item) => item.id === "activity")?.signals.find((item) => item.id === "consistency");
    expect(consistency?.evidence[0]?.detail).toMatch(/calendar unavailable/);
  });
});

describe("analyzeProfile — technologies", () => {
  it("separates strong (scored) and weak (shown only) technologies", () => {
    const result = analyzeProfile(profile([provenRepo("app", { files: { ...strongRepo("app").files, readme: `${GOOD_README}\nDeployed on Kubernetes.` } })]), NOW);
    const kubernetes = result.technologies.find((item) => item.name === "Kubernetes");
    expect(kubernetes?.strength).toBe("weak");
    expect(result.techByCategory.devops).not.toContain("Kubernetes");
    expect(result.techByCategory.frontend).toEqual(expect.arrayContaining(["Next.js", "React"]));
  });

  it("ignores technologies that only appear in forks", () => {
    const result = analyzeProfile(profile([strongRepo("forked", { isFork: true }), repo({ name: "own" })]), NOW);
    expect(result.technologies.find((item) => item.name === "Stripe")).toBeUndefined();
  });

  it("ranks repos with more evidence first", () => {
    const result = analyzeProfile(profile([repo({ name: "aaa-bare" }), strongRepo("zzz-strong")]), NOW);
    expect(result.topRepos[0]).toBe("zzz-strong");
  });
});
