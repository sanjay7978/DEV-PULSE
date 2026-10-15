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
      weight: 0.5,
      reasons: ["@dev authored 5 of 100 commits"],
    });
    expect(classify({ commitCount: 100, authoredCommitCount: 5 }, false)).toMatchObject({ classification: "original", weight: 1 });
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
