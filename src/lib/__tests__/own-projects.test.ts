import { describe, expect, it } from "vitest";
import { xrayProjects } from "@/lib/own-projects";
import type { AnalysisResult } from "@/lib/schemas";

type Project = AnalysisResult["projects"][number];
const project = (name: string, commits: number | null, over: Partial<Project> = {}) => ({ name, commits, classification: "original", authoredShare: 1, ...over }) as Project;

describe("xrayProjects", () => {
  it("puts the developer's own biggest projects first and leaves forks and the profile README out", () => {
    const projects = [
      project("small", 5),
      project("dev", 900),
      project("team-app", 500, { authoredShare: 0.2 }),
      project("forked", 800, { classification: "fork" }),
      project("main", 120),
      project("unknown", null),
    ];
    expect(xrayProjects({ projects, profile: { username: "Dev" } })).toEqual(["main", "small", "unknown", "team-app"]);
  });

  it("is empty when there is nothing to draw", () => {
    expect(xrayProjects({ projects: [], profile: { username: "dev" } })).toEqual([]);
  });
});
