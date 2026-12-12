import { describe, expect, it } from "vitest";
import { analyzeProfile } from "../index";
import { NOW, packageJson, profile, repo } from "./fixtures";

describe("analyzeProfile — projects (resume-check facts)", () => {
  it("lists inspected repos with dates, authorship, code-backed tech and practices", () => {
    const app = repo({
      name: "fin-track",
      description: "Personal finance tracker",
      commitCount: 20,
      authoredCommitCount: 15,
      createdAt: "2025-03-01T00:00:00Z",
      files: { packageJson: packageJson(["react", "express"]) },
      samples: { "src/app.ts": 'import React from "react";\nimport express from "express";' },
    });
    const result = analyzeProfile(profile([app, repo({ name: "forked", isFork: true }), repo({ name: "shallow", rootEntries: null })]), NOW);
    expect(result.projects.map((project) => project.name)).toEqual(["fin-track"]);
    expect(result.projects[0]).toMatchObject({
      description: "Personal finance tracker",
      createdAt: "2025-03-01T00:00:00Z",
      commits: 20,
      authoredShare: 0.75,
      classification: "original",
    });
    expect(result.projects[0].technologies).toEqual(expect.arrayContaining(["React", "Express.js"]));
    expect(result.projects[0].technologies).not.toContain("TypeScript");
  });

  it("hides authorship when GitHub links no commits to the account (a different commit email)", () => {
    const result = analyzeProfile(profile([repo({ name: "a", commitCount: 30, authoredCommitCount: 0 }), repo({ name: "b", commitCount: 12, authoredCommitCount: 0 })]), NOW);
    expect(result.projects.every((project) => project.authoredShare === null)).toBe(true);
    expect(result.projects.every((project) => project.commits !== null)).toBe(true);
  });
});
