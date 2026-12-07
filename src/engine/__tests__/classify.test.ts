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
    expect(classify({ diskUsageKb: 0 })).toMatchObject({ classification: "empty", weight: 0 });
  });

  it("discounts tutorial-style names and boilerplate READMEs", () => {
    expect(classify({ name: "netflix-clone" })).toMatchObject({ classification: "tutorial", weight: 0.3 });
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

  it("discounts single-commit bulk uploads", () => {
    expect(classify({ commitCount: 1, authoredCommitCount: 1 })).toMatchObject({ classification: "original", weight: 0.6 });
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
