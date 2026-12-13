import { describe, expect, it } from "vitest";
import { classifyRepo, looksLikeTutorialName } from "../classify";
import { extractRepoFacts } from "../facts";
import { repo } from "./fixtures";

const classify = (overrides: Parameters<typeof repo>[0], authorshipReliable = true) =>
  classifyRepo(extractRepoFacts(repo(overrides)), "dev", authorshipReliable);

describe("classifyRepo", () => {
  it("gives forks and empty repos zero weight", () => {
    expect(classify({ isFork: true })).toMatchObject({ classification: "fork", weight: 0 });
    expect(classify({ isEmpty: true })).toMatchObject({ classification: "empty", weight: 0 });
  });

  it("trusts the empty flag when disk usage is missing or zero", () => {
    for (const diskUsageKb of [null, 0]) {
      expect(classify({ diskUsageKb, isEmpty: false })).toMatchObject({ classification: "original", weight: 1 });
    }
  });

  it("discounts tutorial-style names and boilerplate READMEs", () => {
    expect(classify({ name: "netflix-clone" })).toMatchObject({ classification: "tutorial", weight: 0.25, reasons: ["Name matches a common tutorial project, with 40 commits"] });
    expect(classify({ name: "weather-app", commitCount: 3, authoredCommitCount: 3 })).toMatchObject({ classification: "tutorial", weight: 0.25 });
    expect(classify({ name: "Todo_App" })).toMatchObject({ classification: "tutorial" });
    expect(
      classify({ name: "dashboard", files: { readme: "# Getting Started with Create React App\n\nscripts" } }),
    ).toMatchObject({ classification: "tutorial", reasons: ["README is unmodified framework boilerplate"] });
  });

  it("discounts repos mostly written by others, but only when authorship data is reliable", () => {
    expect(classify({ commitCount: 100, authoredCommitCount: 5 })).toMatchObject({
      classification: "low-authorship",
      weight: 0.1,
      reasons: ["@dev authored 5 of 100 commits (counted at 10%)"],
    });
    expect(classify({ commitCount: 100, authoredCommitCount: 5 }, false)).toMatchObject({ classification: "original", weight: 1 });
  });

  it("weights a repo by the owner's share of commits, full from 60%", () => {
    expect(classify({ commitCount: 100, authoredCommitCount: 60 })).toMatchObject({ classification: "original", weight: 1 });
    expect(classify({ commitCount: 100, authoredCommitCount: 30 })).toMatchObject({
      classification: "original",
      weight: 0.5,
      reasons: ["@dev authored 30 of 100 commits (counted at 50%)"],
    });
  });

  it("leaves bot commits out of the total, and says so", () => {
    const sample = Array.from({ length: 20 }, (_, index) => ({
      at: "2026-09-01T00:00:00Z",
      message: "chore",
      author: index < 10 ? "dependabot[bot]" : "dev",
      ci: null,
    }));
    // 100 commits, half of them by bots: 50 human commits, 40 of them the owner's.
    const result = classify({ commitCount: 100, authoredCommitCount: 40, recentCommits: sample });
    expect(result.weight).toBe(1);
    expect(result.reasons).toEqual(["10 of the latest 20 commits are by bots; about 50 bot commits left out of the total"]);
    // Bots can't inflate a share either: the owner never counts for more than their own commits.
    expect(classify({ commitCount: 100, authoredCommitCount: 10, recentCommits: sample }).weight).toBe(0.33);
  });

  it("discounts single-commit bulk uploads to 30%", () => {
    expect(classify({ commitCount: 1, authoredCommitCount: 1 })).toMatchObject({
      classification: "original",
      weight: 0.3,
      reasons: ["Only 1 commit: the code arrived as a bulk upload (counted at 30%)"],
    });
    expect(classify({ commitCount: 2, authoredCommitCount: 2 }).weight).toBe(0.3);
    expect(classify({ commitCount: 3, authoredCommitCount: 3 }).weight).toBe(1);
  });

  it("keeps a tutorial-named repo the owner built on for months mostly counted", () => {
    expect(classify({ name: "todo-app", commitCount: 60, authoredCommitCount: 60, earlyAuthoredCommits: 20 })).toMatchObject({
      classification: "original",
      weight: 0.7,
      reasons: ["Name matches a common tutorial project, but 60 commits over months: counted at 70%"],
    });
  });

  it("flags one huge commit as low evidence of process, lightly", () => {
    const commits = [12_000, 40, 25, 10].map((additions, index) => ({ at: `2026-09-0${index + 1}T00:00:00Z`, message: "work on it", author: "dev", ci: null, additions }));
    const result = classify({ commitCount: 30, authoredCommitCount: 30, recentCommits: commits });
    expect(result.weight).toBe(0.85);
    expect(result.reasons).toEqual(["One commit added 12,000 lines (99% of recent changes): low evidence of process"]);
    // Steady large commits are not one dump.
    const steady = [3_000, 3_000, 3_000].map((additions, index) => ({ at: `2026-09-0${index + 1}T00:00:00Z`, message: "work on it", author: "dev", ci: null, additions }));
    expect(classify({ commitCount: 30, authoredCommitCount: 30, recentCommits: steady }).weight).toBe(1);
  });

  it("keeps ordinary original work at full weight", () => {
    expect(classify({ name: "inventory-service" })).toEqual({
      name: "inventory-service",
      url: "https://github.com/dev/inventory-service",
      classification: "original",
      weight: 1,
      reasons: [],
    });
  });
});

describe("looksLikeTutorialName", () => {
  it.each(["todo", "my-todo-list", "tic-tac-toe", "weather-app", "amazon-clone", "100-days-of-code", "learning-react"])(
    "flags %s",
    (name) => expect(looksLikeTutorialName(name)).toBe(true),
  );
  it.each(["todoist-sync-engine", "calculus-solver", "clonezilla-ui", "inventory-service"])("does not flag %s", (name) =>
    expect(looksLikeTutorialName(name)).toBe(false),
  );
});
