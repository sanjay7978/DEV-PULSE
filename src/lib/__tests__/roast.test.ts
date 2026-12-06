import { describe, expect, it } from "vitest";
import demoReport from "@/lib/__tests__/fixtures/sample-report.json";
import { allTexts, lineFor, MAX_LINE, pickLine, roastLines, roastPath, RULES, shortName } from "@/lib/roast";
import { analysisResultSchema, type AnalysisResult } from "@/lib/schemas";

const demo = analysisResultSchema.parse(demoReport);
type Project = AnalysisResult["projects"][number];

const project = (name: string, extra: Partial<Project> = {}): Project => ({
  ...demo.projects[0],
  name,
  classification: "original",
  authoredShare: 1,
  commits: 10,
  createdAt: "2026-01-01T00:00:00Z",
  technologies: [],
  practices: { tests: false, ci: false },
  ...extra,
});

/** The demo report with its projects (and anything else) replaced. */
const withReport = (changes: Partial<AnalysisResult>): AnalysisResult => ({ ...structuredClone(demo), ...changes });
const ids = (report: AnalysisResult, mode: "roast" | "toast") => roastLines(report, mode).map((line) => line.id);

describe("roastLines", () => {
  it("is deterministic and every line has receipts", () => {
    for (const mode of ["roast", "toast"] as const) {
      const lines = roastLines(demo, mode);
      expect(roastLines(demo, mode)).toEqual(lines);
      expect(lines.length).toBeGreaterThan(0);
      expect(new Set(lines.map((line) => line.id)).size).toBe(lines.length);
      for (const line of lines) {
        expect(line.mode).toBe(mode);
        expect(line.receipt.length).toBeGreaterThan(10);
        expect(line.repos.length).toBeLessThanOrEqual(3);
      }
    }
  });

  it("roasts missing tests and CI only when no own project has them", () => {
    const bare = withReport({ projects: [project("one"), project("two"), project("three")] });
    expect(ids(bare, "roast")).toEqual(expect.arrayContaining(["no-tests", "no-ci"]));
    expect(roastLines(bare, "roast").find((line) => line.id === "no-tests")?.text).toMatch(/^3 projects/);

    const tested = withReport({ projects: [project("one", { practices: { tests: true, ci: true } }), project("two")] });
    expect(ids(tested, "roast")).not.toContain("no-tests");
    expect(ids(tested, "roast")).not.toContain("no-ci");
    expect(ids(tested, "toast")).toContain("ci");
  });

  it("toasts tests with a proof target in the first tested repo", () => {
    const report = withReport({ projects: [project("alpha", { practices: { tests: true, ci: false } }), project("beta", { practices: { tests: true, ci: false } }), project("gamma")] });
    const line = roastLines(report, "toast").find((item) => item.id === "tested");
    expect(line?.text).toBe("Tests in 2 of 3 projects. Someone sleeps well at night.");
    expect(line?.proof).toEqual({ repo: "alpha", claim: "tests" });
    expect(line?.repos).toEqual(["alpha", "beta"]);
  });

  it("only names README-only technologies in the README roast", () => {
    const line = roastLines(demo, "roast").find((item) => item.id === "readme-only");
    const weak = new Set(demo.technologies.filter((technology) => technology.strength === "weak").map((technology) => technology.name));
    const strong = demo.technologies.filter((technology) => technology.strength === "strong").map((technology) => technology.name);
    expect(line).toBeDefined();
    for (const name of strong) expect(line!.text).not.toContain(name);
    expect([...weak].some((name) => line!.text.includes(name))).toBe(true);
  });

  it("never dunks on a one-project account for missing practices", () => {
    const fresh = withReport({ projects: [project("hello-world")], repoStats: { ...demo.repoStats, empty: 0, tutorial: 0, forks: 0 }, technologies: [] });
    for (const id of ["no-tests", "no-ci", "no-license", "no-demo", "one-language"]) expect(ids(fresh, "roast")).not.toContain(id);
  });

  it("never toasts forks, someone else's repos or the profile README repo", () => {
    const report = withReport({
      projects: [
        project("a-fork", { classification: "fork", commits: 900, practices: { tests: true, ci: true } }),
        project("team-repo", { authoredShare: 0.2, commits: 800, practices: { tests: true, ci: true } }),
        project(demo.profile.username, { commits: 700, practices: { tests: true, ci: true } }),
        project("mine"),
      ],
    });
    const text = JSON.stringify(roastLines(report, "toast"));
    expect(text).not.toMatch(/a-fork|team-repo|900|800|700/);
    expect(ids(report, "toast")).not.toContain("tested");
    expect(ids(report, "toast")).not.toContain("ci");
    expect(ids(report, "toast")).not.toContain("commitment");
  });

  it("falls back to an honest line when nothing applies", () => {
    const empty = withReport({ projects: [], technologies: [], activity: null, repoStats: { ...demo.repoStats, empty: 0, tutorial: 0, forks: 0 }, score: 20 });
    const roast = roastLines(empty, "roast");
    const toast = roastLines(empty, "toast");
    expect(roast.map((line) => line.id)).toEqual(["fallback-roast"]);
    expect(toast.map((line) => line.id)).toEqual(["fallback-toast"]);
    expect(roast[0].text).toContain("No original projects yet");
  });

  it("keeps every variant under the length limit, even with very long repo names", () => {
    const long = "an-extremely-long-repository-name-that-goes-on-and-on-forever";
    const report = withReport({
      projects: [project(long, { commits: 9_999, practices: { tests: true, ci: true } }), project(`${long}-2`, { practices: { tests: true, ci: false } })],
      repositories: demo.repositories.map((repo, index) => (index === 0 ? { ...repo, name: long, stars: 99_999 } : repo)),
    });
    const texts = allTexts(report);
    expect(texts.length).toBeGreaterThan(5);
    for (const text of [...texts, ...allTexts(demo)]) expect(text.length, text).toBeLessThanOrEqual(MAX_LINE);
    expect(JSON.stringify(roastLines(report, "toast"))).toContain(shortName(long));
  });

  it("passes prompt- or HTML-looking repo names through as plain data", () => {
    const sneaky = "<img src=x onerror=alert(1)>";
    const report = withReport({ projects: [project(sneaky, { practices: { tests: true, ci: true } }), project("other")] });
    const line = roastLines(report, "toast").find((item) => item.id === "ci");
    expect(line?.repos).toEqual([sneaky]);
    expect(line?.text.startsWith(shortName(sneaky))).toBe(true);
  });

  it("has unique rule ids", () => {
    expect(new Set(RULES.map((rule) => rule.id)).size).toBe(RULES.length);
  });
});

describe("pickLine", () => {
  it("cycles through every line without repeats, both ways", () => {
    const lines = roastLines(demo, "roast");
    const seen = lines.map((_, index) => pickLine(lines, index).id);
    expect(new Set(seen).size).toBe(lines.length);
    expect(pickLine(lines, lines.length)).toBe(lines[0]);
    expect(pickLine(lines, -1)).toBe(lines.at(-1));
  });
});

describe("lineFor", () => {
  it("reads share links and clamps bad input", () => {
    const toasts = roastLines(demo, "toast");
    expect(lineFor(demo, "toast", "2")).toMatchObject({ mode: "toast", n: 2, line: toasts[1] });
    expect(lineFor(demo, "nonsense", "abc")).toMatchObject({ mode: "roast", n: 1 });
    expect(lineFor(demo, "toast", "999").n).toBe(toasts.length);
    expect(lineFor(demo, "toast", "-4").n).toBe(1);
    expect(lineFor(demo, undefined, undefined).mode).toBe("roast");
  });
});

describe("roastPath", () => {
  it("is lower-case and encoded", () => {
    expect(roastPath("SanJay", "toast", 2)).toBe("/report/sanjay/roast?mode=toast&n=2");
  });
});
