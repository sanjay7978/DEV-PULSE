import { describe, expect, it } from "vitest";
import { ciProof } from "../evidence";
import { extractRepoFacts } from "../facts";
import { applyFix, ecosystemOf, FIX_KINDS, fixCandidates, fixPlan, MAX_FIX_STEPS, MIN_FIX_GAIN, unroundedScore } from "../fix-plan";
import { analyzeProfile, rememberingReader } from "../index";
import type { ProfileInput } from "../types";
import { ATTACK_PROFILES, NOW, packageJson, profile, repo, strongProfile, strongRepo, thinProfile, weeklyContributions } from "./fixtures";

/** A plain repo: code, a package.json, nothing else. */
function bareRepo(name: string, overrides = {}) {
  return repo({
    name,
    languages: { JavaScript: 60_000 },
    primaryLanguage: "JavaScript",
    rootEntries: [
      { name: "src", type: "tree" },
      { name: "package.json", type: "blob" },
    ],
    files: { packageJson: JSON.stringify({ name, dependencies: { express: "^4.0.0", pg: "^8.0.0" } }) },
    ...overrides,
  });
}

/** Any write to the input then throws: remembered repos must never be mutated. */
function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

/** Replays the plan's steps on the input and returns the engine score. */
function replay(input: ProfileInput, plan: ReturnType<typeof fixPlan>): number {
  let current = input;
  for (const step of plan.steps) {
    current = {
      ...current,
      repos: current.repos.map((item) => {
        if (item.name !== step.repo) return item;
        const patch = applyFix(step.kind, item);
        if (!patch) throw new Error(`step ${step.kind} no longer applies to ${step.repo}`);
        return patch.repo;
      }),
    };
  }
  return analyzeProfile(current, NOW).score;
}

describe("fixPlan", () => {
  const input = profile([bareRepo("orders-api"), bareRepo("chat-server"), bareRepo("notes-app")], { contributions: weeklyContributions(30) });

  it("measures every gain with the real engine, and the steps add up", () => {
    const plan = fixPlan(input, NOW);
    expect(plan.steps.length).toBeGreaterThan(0);
    expect(plan.steps.length).toBeLessThanOrEqual(MAX_FIX_STEPS);
    expect(plan.before).toBe(analyzeProfile(input, NOW).score);

    for (const step of plan.steps) expect(step.gain).toBeGreaterThanOrEqual(MIN_FIX_GAIN);
    expect(plan.steps.reduce((sum, step) => sum + step.gain, 0)).toBeCloseTo(plan.points, 5);
    expect(plan.after).toBe(plan.steps.at(-1)!.scoreAfter);
    expect(replay(input, plan)).toBe(plan.after);
  });

  it("reports what the signals earned, not what category rounding made of it", () => {
    for (const step of fixPlan(input, NOW).steps) {
      expect(step.gain).toBeCloseTo(step.signals.reduce((sum, signal) => sum + signal.delta, 0), 5);
    }
    const result = analyzeProfile(input, NOW);
    expect(Math.abs(unroundedScore(result) - result.score)).toBeLessThanOrEqual(result.categories.length / 2);
  });

  it("leaves repos with no push in the last year alone", () => {
    const old = bareRepo("finished-2021", { pushedAt: "2021-05-01T00:00:00Z" });
    expect(fixPlan(profile([old]), NOW).steps).toEqual([]);
    const targets = new Set(fixPlan(profile([old, bareRepo("current")]), NOW).steps.map((step) => step.repo));
    expect([...targets]).toEqual(["current"]);
  });

  it("is deterministic", () => {
    expect(fixPlan(input, NOW)).toEqual(fixPlan(input, NOW));
  });

  it("doesn't read an untouched repo again for every change it tries", () => {
    let reads = 0;
    const untouched = bareRepo("finished-2021", { pushedAt: "2021-05-01T00:00:00Z" });
    const { files } = untouched;
    Object.defineProperty(untouched, "files", { enumerable: true, get: () => (reads++, files) });
    const input = profile([untouched, bareRepo("orders-api"), bareRepo("chat-server")]);

    extractRepoFacts(untouched);
    const perExtraction = reads;
    reads = 0;
    analyzeProfile(input, NOW);
    const perRun = reads;
    const perRemembered = perRun - perExtraction;
    expect(perExtraction).toBeGreaterThan(perRemembered);

    const baseline = analyzeProfile(input, NOW);
    reads = 0;
    const plan = fixPlan(input, NOW, baseline);
    expect(plan.steps.length).toBeGreaterThan(1);
    const trials = (reads - perExtraction) / Math.max(1, perRemembered);
    expect(trials).toBeGreaterThan(10);
    // Reading it every time would cost `perRun` for each of those trials.
    expect(reads).toBeLessThan((trials * perRun) / 2);
  });

  it("builds several steps for one repo on top of each other, never on what it remembered from before", () => {
    const input = deepFreeze(profile([bareRepo("orders-api")], { contributions: weeklyContributions(30) }));
    const plan = fixPlan(input, NOW);
    expect(plan.steps.length).toBeGreaterThanOrEqual(3);
    expect(new Set(plan.steps.map((step) => step.repo))).toEqual(new Set(["orders-api"]));

    let current: ProfileInput = input;
    for (const step of plan.steps) {
      const patch = applyFix(step.kind, current.repos[0], undefined, NOW);
      expect(patch?.file ?? null).toEqual(step.file);
      const next = { ...current, repos: [patch!.repo] };
      const gain = unroundedScore(analyzeProfile(next, NOW)) - unroundedScore(analyzeProfile(current, NOW));
      expect(step.gain).toBeCloseTo(gain, 5);
      expect(step.scoreAfter).toBe(analyzeProfile(next, NOW).score);
      current = next;
    }
  });

  it("scores a changed profile the same with a remembering reader as from scratch", () => {
    for (const input of [strongProfile(), thinProfile(), ...Object.values(ATTACK_PROFILES).map((build) => build())]) {
      const reader = rememberingReader();
      expect(analyzeProfile(input, NOW, reader)).toEqual(analyzeProfile(input, NOW));
      for (const target of input.repos.slice(0, 3)) {
        for (const kind of FIX_KINDS) {
          const patch = applyFix(kind, target, undefined, NOW);
          if (!patch) continue;
          const changed = { ...input, repos: input.repos.map((item) => (item === target ? patch.repo : item)) };
          expect(analyzeProfile(changed, NOW, reader)).toEqual(analyzeProfile(changed, NOW));
        }
      }
      // Nothing a run does may leak into the remembered facts.
      expect(analyzeProfile(input, NOW, reader)).toEqual(analyzeProfile(input, NOW));
    }
  });

  it("explains each step with the signals that moved", () => {
    const plan = fixPlan(input, NOW);
    for (const step of plan.steps) {
      expect(step.signals.length).toBeGreaterThan(0);
      expect(step.signals.some((signal) => signal.delta > 0)).toBe(true);
    }
  });

  it("never suggests what a repo already has", () => {
    const plan = fixPlan(profile([strongRepo("inventory")], { contributions: weeklyContributions(30) }), NOW);
    expect(plan.steps.map((step) => step.kind)).not.toContain("tests");
    expect(plan.steps.map((step) => step.kind)).not.toContain("ci");
    expect(plan.steps.map((step) => step.kind)).not.toContain("docker");
    expect(plan.steps.map((step) => step.kind)).not.toContain("license");
  });

  it("never targets forks, tutorials by name, uninspected repos or the profile README repo", () => {
    const repos = [
      bareRepo("forked", { isFork: true }),
      bareRepo("todo-app"),
      bareRepo("not-inspected", { files: null, rootEntries: null }),
      bareRepo("dev"),
      bareRepo("real-project"),
    ];
    const targets = new Set(fixPlan(profile(repos), NOW).steps.map((step) => step.repo));
    expect([...targets]).toEqual(["real-project"]);
  });

  it("offers to replace a boilerplate README, which also lifts the repo's weight", () => {
    const boilerplate = "# my-shop\n\nThis template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.";
    const shop = bareRepo("my-shop", { files: { readme: boilerplate, packageJson: packageJson(["react"]) } });
    const input = profile([shop]);
    expect(analyzeProfile(input, NOW).repos[0].weight).toBe(0.3);
    expect(fixCandidates(input, analyzeProfile(input, NOW), NOW)).toEqual(["my-shop"]);

    const patch = applyFix("readme", shop);
    expect(patch?.file?.mode).toBe("replace");
    const after = analyzeProfile({ ...input, repos: [patch!.repo] }, NOW);
    expect(after.repos[0].weight).toBe(1);
  });

  it("returns an empty plan when nothing small helps", () => {
    const plan = fixPlan(profile([strongRepo("inventory")]), NOW);
    expect(plan.after).toBeGreaterThanOrEqual(plan.before);
    const empty = fixPlan(profile([]), NOW);
    expect(empty).toEqual({ before: empty.before, after: empty.before, points: 0, steps: [] });
  });

  it("can't be fooled by a README that only talks about tests and Docker", () => {
    const talker = bareRepo("talker", {
      files: {
        packageJson: JSON.stringify({ name: "talker", dependencies: { express: "^4.0.0" } }),
        readme: "# talker\n\nFully tested with Jest and pytest, shipped with Docker and GitHub Actions CI.",
      },
    });
    const facts = extractRepoFacts(talker);
    expect(applyFix("tests", talker, facts)).not.toBeNull();
    expect(applyFix("docker", talker, facts)).not.toBeNull();
    expect(applyFix("ci", talker, facts)).not.toBeNull();
  });

  it("stays within its time budget on a large profile", () => {
    const repos = Array.from({ length: 100 }, (_, index) => (index < 24 ? bareRepo(`repo-${index}`) : bareRepo(`repo-${index}`, { files: null, rootEntries: null })));
    const big = profile(repos, { contributions: weeklyContributions(40) });
    // CPU time of this test process, not wall time: other test files running
    // in parallel would otherwise push a fast run over the budget. The budget
    // catches order-of-magnitude regressions (the analyze route has 60 s), so
    // it leaves room for slow shared CI runners (1.57 s was seen on GitHub).
    const start = process.cpuUsage();
    fixPlan(big, NOW);
    const used = process.cpuUsage(start);
    expect((used.user + used.system) / 1_000).toBeLessThan(3_000);
  });
});

describe("applyFix", () => {
  it("each file it offers sets the fact the engine reads", () => {
    const base = bareRepo("checker");
    const facts = (kind: (typeof FIX_KINDS)[number]) => extractRepoFacts(applyFix(kind, base)!.repo);
    expect(facts("tests").tests.length).toBeGreaterThan(0);
    expect(facts("ci").ci).toEqual(["ci.yml"]);
    expect(facts("types").typeSafety).toContain("tsconfig.json");
    expect(facts("docker").containers).toEqual(["Dockerfile"]);
    expect(facts("test-runner").strongTech.has("Vitest")).toBe(true);
  });

  it("writes CI for each ecosystem it knows, and none for the rest", () => {
    const cases = [
      bareRepo("n"),
      repo({ name: "p", primaryLanguage: "Python", files: { requirementsTxt: "flask" } }),
      repo({ name: "g", rootEntries: [{ name: "go.mod", type: "blob" }] }),
      repo({ name: "r", rootEntries: [{ name: "Cargo.toml", type: "blob" }] }),
      repo({ name: "m", rootEntries: [{ name: "pom.xml", type: "blob" }] }),
      repo({ name: "c", rootEntries: [{ name: "CMakeLists.txt", type: "blob" }] }),
    ];
    for (const item of cases) {
      const patched = applyFix("ci", item);
      expect(patched, item.name).not.toBeNull();
      expect(extractRepoFacts(patched!.repo).ci).toEqual(["ci.yml"]);
    }
    const unknown = repo({ name: "x", primaryLanguage: "Haskell", files: {} });
    expect(ecosystemOf(unknown)).toBe("other");
    expect(applyFix("ci", unknown)).toBeNull();
  });

  it("only suggests a live demo for apps with a frontend", () => {
    expect(applyFix("demo", bareRepo("api"))).toBeNull();
    expect(applyFix("demo", bareRepo("site", { files: { packageJson: packageJson(["react"]) }, samples: { "src/main.ts": 'import React from "react";' } }))).not.toBeNull();
  });

  it("appends to a real README instead of replacing it", () => {
    const text = "# notes\n\nShort intro.";
    const patch = applyFix("readme", bareRepo("notes", { files: { readme: text } }));
    expect(patch?.file?.mode).toBe("append");
    expect(patch?.repo.files?.readme?.startsWith(text)).toBe(true);
  });

  it("simulates the proof the score now asks for: a passing run, a live link, a second real test file", () => {
    const sources = Array.from({ length: 4 }, (_, index) => ({ path: `src/m${index}.ts`, size: 900 }));
    const base = bareRepo("shop", {
      files: { packageJson: packageJson(["react"], ["vitest"]) },
      tree: [...sources, { path: "tests/cart.test.ts", size: 400 }],
      samples: {
        "src/m0.ts": 'import React from "react";',
        "tests/cart.test.ts": 'it("adds", () => expect(addToCart(item)).toContain(item));',
      },
      recentCommits: [{ at: "2026-10-01T00:00:00Z", message: "work", author: "dev", ci: null }],
      homepageUrl: "https://shop.example.com",
      homepageCheck: { ok: false, status: 404, reason: "HTTP 404" },
    });
    const ci = applyFix("ci", base, extractRepoFacts(base), NOW)!;
    expect(ci.repo.recentCommits?.[0]).toMatchObject({ ci: "success", at: NOW.toISOString() });
    expect(ciProof(ci.repo, extractRepoFacts(ci.repo).ci, NOW).state).toBe("passing");

    const demo = applyFix("demo", base)!;
    expect(demo.repo.homepageUrl).toBe("https://shop.example.com");
    expect(demo.repo.homepageCheck?.ok).toBe(true);

    expect(extractRepoFacts(base).testProof.value).toBe(0);
    const tests = applyFix("tests", base)!;
    expect(tests.repo.tree?.some((file) => file.path === tests.file?.path)).toBe(true);
    expect(extractRepoFacts(tests.repo).testProof.value).toBeGreaterThan(0);
  });

  it("offers a starter test that loads a real module, so it counts and isn't a literal assertion", () => {
    const sources = Array.from({ length: 4 }, (_, index) => ({ path: `src/m${index}.ts`, size: 900 }));
    const node = bareRepo("shop", { files: { packageJson: packageJson(["express"], ["vitest"]) }, tree: [...sources, { path: "tests/a.test.ts", size: 400 }], samples: { "tests/a.test.ts": 'import { m } from "../src/m0";\nit("m", () => expect(m()).toBe(1));' } });
    const patch = applyFix("tests", node)!;
    expect(patch.file?.content).toContain('import * as subject from "../src/m0";');
    expect(patch.file?.content).not.toMatch(/expect\(1 \+ 1\)/);
    expect(extractRepoFacts(patch.repo).testProof.value).toBeGreaterThan(0);
  });
});
