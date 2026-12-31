import { describe, expect, it } from "vitest";
import { ciProof, findSecrets, hasTestCases, importCheck, isSourcePath, isTestPath, pickSampleFiles, testProof } from "../evidence";
import { extractRepoFacts } from "../facts";
import { analyzeProfile } from "../index";
import { TECH_RULES } from "../rules";
import { NOW, profile, provenRepo, REAL_TEST, repo, STRONG_SOURCES, strongRepo } from "./fixtures";

const rule = (name: string) => TECH_RULES.find((item) => item.name === name)!;
const signalOf = (result: ReturnType<typeof analyzeProfile>, id: string) =>
  result.categories.flatMap((category) => category.signals).find((item) => item.id === id)!;

describe("paths", () => {
  it("tells tests from source, and skips generated folders and configs", () => {
    expect(isTestPath("src/cart.test.ts")).toBe(true);
    expect(isTestPath("tests/test_cart.py")).toBe(true);
    expect(isTestPath("src/__tests__/cart.ts")).toBe(true);
    expect(isTestPath("pkg/cart_test.go")).toBe(true);
    expect(isSourcePath("src/cart.ts")).toBe(true);
    expect(isSourcePath("node_modules/react/index.js")).toBe(false);
    expect(isSourcePath("vite.config.ts")).toBe(false);
    expect(isSourcePath("src/__generated__/client.ts")).toBe(false);
    expect(isSourcePath("src/client.generated.ts")).toBe(false);
    expect(isSourcePath("src/types.d.ts")).toBe(false);
    expect(isSourcePath("README.md")).toBe(false);
  });

  it("reads files named like tests before helpers in a test folder", () => {
    const picked = pickSampleFiles([
      { path: "tests/arduino_stub.h", size: 700 },
      { path: "tests/test_ai.py", size: 900 },
      { path: "tests/test_server.py", size: 900 },
    ]);
    expect(picked.tests).toEqual(["tests/test_ai.py", "tests/test_server.py", "tests/arduino_stub.h"]);
  });

  it("picks test files from different folders and wiring files first, deterministically", () => {
    const tree = [
      { path: "tests/a.test.ts", size: 500 },
      { path: "tests/b.test.ts", size: 500 },
      { path: "src/__tests__/c.test.ts", size: 500 },
      { path: "src/deep/nested/helper.ts", size: 500 },
      { path: "src/lib/db.ts", size: 500 },
      { path: "src/huge.ts", size: 900_000 },
    ];
    const picked = pickSampleFiles(tree);
    expect(picked.tests).toEqual(["src/__tests__/c.test.ts", "tests/a.test.ts", "tests/b.test.ts"]);
    expect(picked.sources[0]).toBe("src/lib/db.ts");
    expect(picked.sources).not.toContain("src/huge.ts");
    expect(pickSampleFiles([...tree].reverse())).toEqual(picked);
  });
});

describe("trivial tests don't count", () => {
  it("rejects assertions made only of literals, in JS and Python", () => {
    expect(hasTestCases('it("adds", () => { expect(1 + 1).toBe(2); });')).toBe(false);
    expect(hasTestCases('test("true", () => expect("a" + "b").toEqual("ab"));')).toBe(false);
    expect(hasTestCases("def test_math():\n    assert 1 + 1 == 2\n    assert True\n")).toBe(false);
  });

  it("accepts a file with one assertion that exercises project code", () => {
    expect(hasTestCases('import { add } from "../src/add";\nit("adds", () => { expect(1).toBe(1); expect(add(1, 1)).toBe(2); });')).toBe(true);
    expect(hasTestCases("from shop import total\n\ndef test_total():\n    assert total([1]) == 1, 'one item'\n")).toBe(true);
    // Languages DevPulse can't parse this far keep the test-case check alone.
    expect(hasTestCases("#[test]\nfn adds() { assert_eq!(1 + 1, 2); }")).toBe(true);
  });
});

describe("tests need real test cases", () => {
  it("recognizes test cases in several languages", () => {
    expect(hasTestCases(REAL_TEST)).toBe(true);
    expect(hasTestCases('it("always passes", () => expect(1).toBe(1));')).toBe(false);
    expect(hasTestCases("def test_total():\n    assert total([1]) == 1\n")).toBe(true);
    expect(hasTestCases("#[test]\nfn adds() {}")).toBe(true);
    expect(hasTestCases("// TODO: write tests\nexport {};\n")).toBe(false);
  });

  it("gives an empty tests folder nothing", () => {
    const empty = repo({ rootEntries: [{ name: "tests", type: "tree" }], tree: [{ path: "src/app.ts", size: 900 }], samples: {} });
    expect(testProof(empty, ["tests/ directory"])).toMatchObject({ value: 0, note: "test folder or runner, but no test files" });
  });

  it("gives a single sample test nothing", () => {
    const one = repo({ tree: [{ path: "tests/smoke.test.ts", size: 300 }, { path: "src/app.ts", size: 900 }], samples: { "tests/smoke.test.ts": REAL_TEST } });
    expect(testProof(one, []).value).toBe(0);
  });

  it("gives test files without test cases nothing", () => {
    const hollow = repo({
      tree: [{ path: "tests/a.test.ts", size: 300 }, { path: "tests/b.test.ts", size: 300 }, { path: "src/app.ts", size: 900 }],
      samples: { "tests/a.test.ts": "export {};\n", "tests/b.test.ts": "// soon\n" },
    });
    expect(testProof(hollow, []).value).toBe(0);
  });

  it("does not reward suites of constant expectations", () => {
    const padded = provenRepo("padded", {
      samples: {
        "tests/stock.test.ts": 'it("truth", () => expect(true).toBeTruthy());',
        "tests/orders.test.ts": 'it("number", () => expect(1).toBe(1));',
      },
    });
    expect(testProof(padded, []).value).toBe(0);
  });

  it("scores a suite by its test-to-source ratio", () => {
    const proof = extractRepoFacts(provenRepo("shop")).testProof;
    expect(proof).toMatchObject({ testFiles: 3, sourceFiles: 12, value: 1 });
    const thin = provenRepo("thin", { tree: [...provenRepo("x").tree!, ...Array.from({ length: 24 }, (_, index) => ({ path: `src/more/m${index}.ts`, size: 900 }))] });
    expect(extractRepoFacts(thin).testProof.value).toBeCloseTo(3 / 36 / 0.25, 5);
  });

  it("falls back to name-based signs at half credit when the tree wasn't read", () => {
    expect(testProof(repo({ tree: null }), ["tests/ directory"]).value).toBe(0.5);
  });
});

describe("CI must be passing and recent", () => {
  const commit = (at: string, ci: "success" | "failure" | null) => ({ at, message: "work", author: "dev", ci });

  it("counts a recent passing run", () => {
    expect(ciProof(repo({ recentCommits: [commit("2026-10-01T00:00:00Z", "success")] }), ["ci.yml"], NOW)).toMatchObject({ state: "passing", value: 1 });
  });

  it("does not credit an unrelated passing deployment workflow", () => {
    const files = { workflows: { "deploy.yml": "steps:\n  - run: npm run deploy", "test.yml": "steps:\n  - run: npm test" } };
    const recent = commit("2026-10-01T00:00:00Z", "success");
    const deployment = repo({ files, recentCommits: [{ ...recent, passingWorkflows: [".github/workflows/deploy.yml"] }] });
    const testing = repo({ files, recentCommits: [{ ...recent, passingWorkflows: [".github/workflows/test.yml"] }] });
    expect(ciProof(deployment, Object.keys(files.workflows), NOW)).toMatchObject({ state: "tests-unverified", value: 0 });
    expect(ciProof(testing, Object.keys(files.workflows), NOW)).toMatchObject({ state: "passing", value: 1 });
  });

  it("requires a successful test step for the inspected revision", () => {
    const files = { workflows: { "ci.yml": "steps:\n  - run: npm ci\n  - run: npm test" } };
    const past = commit("2026-10-01T00:00:00Z", "success");
    const head = { oid: "inspected-head", committedAt: "2026-10-10T00:00:00Z" };
    const historical = repo({ files, recentCommits: [past], head: { ...head, passingSteps: null } });
    const skipped = repo({ files, recentCommits: [past], head: { ...head, passingSteps: { ".github/workflows/ci.yml": ["Run npm ci"] } } });
    const verified = repo({ files, recentCommits: [past], head: { ...head, passingSteps: { ".github/workflows/ci.yml": ["Run npm test"] } } });
    expect(ciProof(historical, ["ci.yml"], NOW)).toMatchObject({ state: "unknown", value: 0 });
    expect(ciProof(skipped, ["ci.yml"], NOW)).toMatchObject({ state: "tests-unverified", value: 0 });
    expect(ciProof(verified, ["ci.yml"], NOW)).toMatchObject({ state: "passing", value: 1, at: head.committedAt });
  });

  it("uses the last finished run while the newest commit's tests are still running", () => {
    const files = { workflows: { "ci.yml": "steps:\n  - run: npm test", "deploy.yml": "steps:\n  - run: npm run deploy" } };
    const path = ".github/workflows/ci.yml";
    const head = (pendingRuns?: Array<{ path: string; committedAt: string; passingSteps: string[] }>) =>
      repo({ files, recentCommits: [], head: { oid: "new", committedAt: "2026-10-10T00:00:00Z", passingSteps: {}, pendingRuns } });
    const judge = (project: ReturnType<typeof repo>) => ciProof(project, Object.keys(files.workflows), NOW);
    expect(judge(head([{ path, committedAt: "2026-10-01T00:00:00Z", passingSteps: ["Run npm test"] }]))).toMatchObject({ state: "passing", value: 1, at: "2026-10-01T00:00:00Z" });
    // Nothing running, a last run that failed, one that is too old, and a pass from another workflow earn nothing.
    expect(judge(head())).toMatchObject({ value: 0 });
    expect(judge(head([{ path, committedAt: "2026-10-01T00:00:00Z", passingSteps: [] }]))).toMatchObject({ value: 0 });
    expect(judge(head([{ path, committedAt: "2026-05-01T00:00:00Z", passingSteps: ["Run npm test"] }]))).toMatchObject({ value: 0 });
    expect(judge(head([{ path: ".github/workflows/deploy.yml", committedAt: "2026-10-01T00:00:00Z", passingSteps: ["Run npm test"] }]))).toMatchObject({ value: 0 });
  });

  it("does not count a custom step name that impersonates a test command", () => {
    const project = repo({
      head: { oid: "pinned-head", committedAt: "2026-10-10T00:00:00Z", passingSteps: { ".github/workflows/main.yml": ["Run npm test"] } },
      files: { workflows: { "main.yml": "steps:\n  - name: 'Run npm test'\n    run: npm run deploy\n  - if: false\n    run: npm test" } },
    });
    expect(ciProof(project, ["main.yml"], NOW)).toMatchObject({ state: "tests-unverified", value: 0 });
  });

  it("gives failing, stale and never-run CI nothing", () => {
    expect(ciProof(repo({ recentCommits: [commit("2026-10-01T00:00:00Z", "failure"), commit("2026-09-01T00:00:00Z", "success")] }), ["ci.yml"], NOW).state).toBe("failing");
    expect(ciProof(repo({ recentCommits: [commit("2026-05-01T00:00:00Z", "success")] }), ["ci.yml"], NOW)).toMatchObject({ state: "stale", value: 0 });
    expect(ciProof(repo({ recentCommits: [commit("2026-10-01T00:00:00Z", null)] }), ["ci.yml"], NOW)).toMatchObject({ state: "never-ran", value: 0 });
  });

  it("judges by the latest commit that has a run", () => {
    expect(ciProof(repo({ recentCommits: [commit("2026-10-10T00:00:00Z", null), commit("2026-10-01T00:00:00Z", "success")] }), ["ci.yml"], NOW).state).toBe("passing");
  });

  it("counts unknown run status at half", () => {
    expect(ciProof(repo({ recentCommits: null }), ["ci.yml"], NOW)).toMatchObject({ state: "unknown", value: 0.5 });
  });
});

describe("dependencies must be imported", () => {
  const sources = { "src/a.ts": "export const a = 1;\n", "src/b.ts": "export const b = 2;\n", "src/c.ts": "export const c = 3;\n" };

  it("finds ES, CommonJS, dynamic and Python imports", () => {
    const withSources = (extra: Record<string, string>) => repo({ samples: { ...sources, ...extra } });
    expect(importCheck(rule("Stripe"), { npm: ["stripe"], python: [] }, withSources({ "src/pay.ts": 'import Stripe from "stripe";' })).imported).toBe(true);
    expect(importCheck(rule("Express.js"), { npm: ["express"], python: [] }, withSources({ "src/s.js": "const express = require('express');" })).imported).toBe(true);
    expect(importCheck(rule("OpenAI"), { npm: ["openai"], python: [] }, withSources({ "src/ai.ts": 'const m = await import("openai/resources");' })).imported).toBe(true);
    expect(importCheck(rule("scikit-learn"), { npm: [], python: ["scikit-learn"] }, withSources({ "train.py": "from sklearn.linear_model import Ridge" })).imported).toBe(true);
  });

  it("doesn't count a name in a comment or a string", () => {
    const check = importCheck(rule("Stripe"), { npm: ["stripe"], python: [] }, repo({ samples: { ...sources, "src/pay.ts": "// TODO: add stripe\nconst label = 'stripe';" } }));
    expect(check).toMatchObject({ checked: true, imported: false });
  });

  it("keeps unverified dependencies weak and accepts proof from a single sample", () => {
    expect(importCheck(rule("Stripe"), { npm: ["stripe"], python: [] }, repo({ samples: { "src/a.ts": "" } }))).toMatchObject({ checked: false, imported: false });
    const sparse = extractRepoFacts(strongRepo("sparse", { samples: { "src/a.ts": "export const a = 1;" } }));
    expect(sparse.weakTech.get("Stripe")).toBe("dependency");
    expect(sparse.capabilities.has("payments")).toBe(false);
    expect(sparse.unverifiedDependencies.get("Stripe")).toMatch(/too few source files/);
    expect(importCheck(rule("Stripe"), { npm: ["stripe"], python: [] }, repo({ samples: { "src/a.ts": 'import Stripe from "stripe";' } }))).toMatchObject({ checked: true, imported: true });
  });

  it("accepts a file only that technology uses as proof", () => {
    expect(importCheck(rule("React"), { npm: ["react"], python: [] }, repo({ tree: [{ path: "src/App.tsx", size: 900 }], samples: sources })).imported).toBe(true);
  });

  it("turns an unused dependency into a mention with a note, and drops its capability", () => {
    const padded = strongRepo("padded", {
      tree: Object.keys(STRONG_SOURCES).map((path) => ({ path, size: 900 })),
      samples: { ...sources, "src/x.ts": "export const x = 1;" },
    });
    const facts = extractRepoFacts(padded);
    expect(facts.strongTech.has("Stripe")).toBe(false);
    expect(facts.weakTech.get("Stripe")).toBe("dependency");
    expect(facts.capabilities.has("payments")).toBe(false);
    expect(facts.unusedDependencies.get("Stripe")).toMatch(/declared but not imported/);
    // Next.js is still proven by its config file? Not here: strongRepo has no next.config, so it's a mention too.
    expect(facts.strongTech.has("Next.js")).toBe(false);
  });
});

describe("scoring with proof", () => {
  it("shows dead demos, failing CI and hollow tests as not counted", () => {
    const shaky = provenRepo("shaky", {
      homepageCheck: { ok: false, status: 404, reason: "HTTP 404" },
      recentCommits: [{ at: "2026-10-10T00:00:00Z", message: "wip", author: "dev", ci: "failure" }],
      samples: { ...STRONG_SOURCES, "tests/stock.test.ts": "export {};", "tests/orders.test.ts": "export {};" },
    });
    const result = analyzeProfile(profile([shaky]), NOW);
    expect(signalOf(result, "live-demo")).toMatchObject({ points: 0, notes: [{ repo: "shaky", detail: expect.stringContaining("HTTP 404") }] });
    expect(signalOf(result, "ci")).toMatchObject({ points: 0, notes: [{ repo: "shaky", detail: expect.stringContaining("failed") }] });
    expect(signalOf(result, "tests").points).toBe(0);
    expect(signalOf(result, "tests").notes?.[0]?.detail).toMatch(/none of the 2 read contain a test case/);
    expect(result.projects[0].practices).toEqual({ tests: false, ci: false });
  });

  it("gives proven practices full repo credit", () => {
    const result = analyzeProfile(profile([provenRepo("shop")]), NOW);
    expect(signalOf(result, "tests").evidence[0].detail).toMatch(/3 test files for 12 source files/);
    expect(signalOf(result, "ci").evidence[0].detail).toMatch(/Latest run passed/);
    expect(result.projects[0].practices).toEqual({ tests: true, ci: true });
  });

  it("measures the longest run of active weeks", () => {
    const days = [0, 1, 2, 3, 10, 11].map((week) => ({ date: new Date(NOW.getTime() - (week * 7 + 1) * 86_400_000).toISOString().slice(0, 10), count: 1 }));
    const result = analyzeProfile(profile([provenRepo("shop")], { contributions: days }), NOW);
    expect(signalOf(result, "stretch").evidence[0].detail).toBe("4 week(s) in a row with contributions");
  });
});

describe("committed secrets", () => {
  // Built at runtime so no key-shaped literal is ever committed.
  const awsKey = ["AKIA", "Q".repeat(16)].join("");
  const openaiKey = ["sk-", "proj-", "a1B2".repeat(10)].join("");
  const googleKey = ["AIza", "x".repeat(35)].join("");

  it("finds environment files but not their templates", () => {
    const found = findSecrets(repo({ rootEntries: [{ name: ".env", type: "blob" }, { name: ".env.example", type: "blob" }], tree: [{ path: "server/.env.production", size: 90 }] }));
    expect(found).toEqual([
      { file: ".env", kind: "environment file" },
      { file: "server/.env.production", kind: "environment file" },
    ]);
  });

  it("finds key patterns in files read, naming the file and kind, never the value", () => {
    const found = findSecrets(repo({ samples: { "src/aws.js": `const key = "${awsKey}";`, "src/ai.ts": `new OpenAI({ apiKey: "${openaiKey}" })` } }));
    expect(found).toEqual([
      { file: "src/ai.ts", kind: "OpenAI or Anthropic API key" },
      { file: "src/aws.js", kind: "AWS access key" },
    ]);
    expect(JSON.stringify(found)).not.toContain(awsKey);
  });

  it("skips Firebase web config keys (public by design), workflow secret references and local database URLs", () => {
    expect(findSecrets(repo({ samples: { "src/firebase.js": `const firebaseConfig = { apiKey: "${googleKey}", authDomain: "x.firebaseapp.com" };` } }))).toEqual([]);
    expect(findSecrets(repo({ files: { workflows: { "ci.yml": "env:\n  KEY: ${{ secrets.OPENAI_API_KEY }}" } } }))).toEqual([]);
    expect(findSecrets(repo({ samples: { "src/db.js": 'connect("postgres://postgres:devpulse@localhost:5432/app")' } }))).toEqual([]);
  });

  it("takes points off practices, with the file as evidence, capped", () => {
    const leaky = (name: string) => provenRepo(name, { rootEntries: [...provenRepo(name).rootEntries!, { name: ".env", type: "blob" }] });
    const clean = analyzeProfile(profile([provenRepo("a"), provenRepo("b"), provenRepo("c")]), NOW);
    const one = analyzeProfile(profile([leaky("a"), provenRepo("b"), provenRepo("c")]), NOW);
    const all = analyzeProfile(profile([leaky("a"), leaky("b"), leaky("c")]), NOW);
    expect(signalOf(one, "secrets")).toMatchObject({ points: -2, maxPoints: 0, evidence: [{ repo: "a", detail: "environment file in .env" }] });
    expect(signalOf(all, "secrets").points).toBe(-4);
    expect(clean.score - one.score).toBe(2);
  });
});
