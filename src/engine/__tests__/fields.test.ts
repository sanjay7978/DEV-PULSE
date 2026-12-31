import { describe, expect, it } from "vitest";
import { repoFields } from "../fields";
import { analyzeProfile } from "../index";
import type { RepoInput } from "../types";
import { NOW, profile, repo } from "./fixtures";

const signal = (repos: RepoInput[], id: string) =>
  analyzeProfile(profile(repos), NOW).categories.flatMap((category) => category.signals).find((item) => item.id === id)!;

/** An editor in C: no manifest, no web framework, years of the owner's commits. */
const editor = (overrides: Partial<RepoInput> = {}) =>
  repo({
    name: "editor",
    primaryLanguage: "C",
    languages: { C: 400_000 },
    commitCount: 300,
    authoredCommitCount: 280,
    rootEntries: [{ name: "Makefile", type: "blob" }, { name: "editor.c", type: "blob" }],
    files: {},
    ...overrides,
  });
const manifest = (extra: object = {}) => ({ packageJson: JSON.stringify({ name: "lib", version: "1.0.0", ...extra }) });

describe("fields", () => {
  it("credits systems work that has no dependencies to detect", () => {
    expect([...repoFields(editor())]).toEqual([["systems", "C"]]);
    expect(signal([editor()], "categories").evidence).toEqual([{ repo: "(profile)", detail: "Systems programming: C in editor" }]);
    expect(signal([editor()], "integration-breadth").evidence).toEqual([{ repo: "editor", detail: "Systems programming" }]);
  });

  it("reads native apps, data, graphics and hardware from the bytes of code", () => {
    const languages = { Swift: 50_000, "Jupyter Notebook": 90_000, GLSL: 45_000, Verilog: 60_000 };
    expect([...repoFields(repo({ languages })).keys()].sort()).toEqual(["data", "graphics", "hardware", "native-apps"]);
  });

  it("counts a package only when it is public and really released", () => {
    expect(repoFields(repo({ languages: {}, files: manifest(), releases: 4 })).get("packages")).toBe("package.json, 4 releases");
    expect(repoFields(repo({ languages: {}, files: manifest(), releases: 2, tags: 2 })).size).toBe(0);
    expect(repoFields(repo({ languages: {}, files: manifest({ private: true }), releases: 9 })).size).toBe(0);
    expect(repoFields(repo({ languages: {}, files: { packageJson: "null" }, releases: 9 })).size).toBe(0);
  });

  it("ignores token amounts of a language, prose and topics", () => {
    const input = repo({ languages: { TypeScript: 90_000, C: 2_000 }, description: "embedded systems kernel in C", topics: ["systems", "gamedev"], files: { readme: "# Kernel\nGame engine, Verilog, iOS app" } });
    expect(repoFields(input).size).toBe(0);
  });

  it("gives forks, bulk uploads and copied trees no field", () => {
    expect(signal([editor({ isFork: true })], "categories").points).toBe(0);
    expect(signal([editor({ commitCount: 1, authoredCommitCount: 1 })], "categories").points).toBe(0);
    const copies = ["a", "b", "c"].map((name) => editor({ name, rootTreeOid: "same" }));
    expect(signal(copies, "categories").points).toBe(signal([editor({ rootTreeOid: "same" })], "categories").points);
  });
});

describe("deep codebases", () => {
  it("count like a multi-layer app, with the evidence spelled out", () => {
    const deep = signal([editor()], "multi-layer");
    expect(deep.points).toBeGreaterThan(0);
    expect(deep.evidence).toEqual([{ repo: "editor", detail: "~400 KB of source built over 280 of your commits" }]);
  });

  it("need both the code and the owner's own commits", () => {
    const points = (overrides: Partial<RepoInput>) => signal([editor(overrides)], "multi-layer").points;
    expect(points({ commitCount: 12, authoredCommitCount: 12 })).toBe(0); // pasted-in code
    expect(points({ languages: { C: 3_000 } })).toBe(0); // commit farming on a tiny repo
    expect(points({ authoredCommitCount: null })).toBe(0); // unknown authorship is not credit
    const half = points({ languages: { C: 60_000 }, commitCount: 60, authoredCommitCount: 60 });
    expect(half).toBeGreaterThan(0);
    expect(half).toBeLessThan(points({}));
  });
});
