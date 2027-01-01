import { describe, expect, it } from "vitest";
import demoReport from "@/lib/__tests__/fixtures/sample-report.json";
import { article, originStory, spanLabel, storyWords } from "@/lib/origin-story";
import { analysisResultSchema, type AnalysisResult } from "@/lib/schemas";
import { ownOriginals } from "@/lib/own-projects";

const demo = analysisResultSchema.parse(demoReport);
const own = ownOriginals(demo)
  .filter((project) => project.name.toLowerCase() !== demo.profile.username.toLowerCase())
  .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.name.localeCompare(b.name));
const strong = new Set(demo.technologies.filter((technology) => technology.strength === "strong" && technology.category !== "language").map((technology) => technology.name));

describe("originStory", () => {
  const story = originStory(demo);

  it("is deterministic and in date order, from the origin to today", () => {
    expect(originStory(demo)).toEqual(story);
    const dates = story.chapters.map((chapter) => chapter.date);
    expect([...dates].sort()).toEqual(dates);
    expect(story.chapters[0].kind).toBe("origin");
    expect(story.chapters.at(-1)!.kind).toBe("today");
    expect(new Set(story.chapters.map((chapter) => chapter.id)).size).toBe(story.chapters.length);
  });

  it("promises years only when the projects span more than one", () => {
    const from = (createdAt: (index: number) => string) =>
      storyWords(originStory({ ...demo, projects: demo.projects.map((project, index) => ({ ...project, createdAt: createdAt(index) })) }));
    const name = demo.profile.name ?? demo.profile.username;
    expect(from(() => "2026-03-01T00:00:00Z")).toEqual({ title: `${name}'s year in code`, timeline: "How it started" });
    expect(from((index) => `${2024 + (index % 2)}-03-01T00:00:00Z`)).toEqual({ title: `${name}'s years in code`, timeline: "Every year" });
    // No original projects at all: still no years to promise.
    expect(storyWords(originStory({ ...demo, projects: [] })).timeline).toBe("How it started");
  });

  it("starts with the earliest own original project", () => {
    expect(story.chapters[0].repos).toEqual([own[0].name]);
    expect(story.span?.from).toBe(own[0].createdAt.slice(0, 10));
  });

  it("gives each proven technology one first-tech chapter, at its earliest own repo", () => {
    const firsts = story.chapters.filter((chapter) => chapter.kind === "first-tech");
    const covered = firsts.flatMap((chapter) => chapter.technologies);
    expect(new Set(covered).size).toBe(covered.length);
    for (const chapter of firsts) {
      for (const technology of chapter.technologies) {
        expect(strong.has(technology)).toBe(true);
        expect(chapter.repos[0]).toBe(own.find((project) => project.technologies.includes(technology))!.name);
      }
    }
    expect(new Set(covered)).toEqual(new Set(own.flatMap((project) => project.technologies.filter((technology) => strong.has(technology)))));
  });

  it("finds the first tests, the first CI and the biggest build", () => {
    const tests = story.chapters.find((chapter) => chapter.kind === "first-tests");
    const ci = story.chapters.find((chapter) => chapter.kind === "first-ci");
    expect(tests?.repos[0]).toBe(own.find((project) => project.practices.tests)?.name);
    expect(ci?.repos[0]).toBe(own.find((project) => project.practices.ci)?.name);
    expect(tests?.proof).toEqual({ repo: tests?.repos[0], claim: "tests" });
    const biggest = [...own].sort((a, b) => (b.commits ?? 0) - (a.commits ?? 0) || a.name.localeCompare(b.name))[0];
    expect(story.chapters.find((chapter) => chapter.kind === "biggest")?.repos[0]).toBe(biggest.name);
  });

  it("counts projects and new technologies per year, and ends at analyzedAt", () => {
    expect(story.eras.reduce((sum, era) => sum + era.projects, 0)).toBe(own.length);
    expect(story.eras.flatMap((era) => era.newTechnologies).length).toBe(story.chapters.filter((chapter) => chapter.kind === "first-tech").flatMap((chapter) => chapter.technologies).length);
    expect(story.today.date).toBe(demo.meta.analyzedAt.slice(0, 10));
    expect(story.chapters.at(-1)!.date >= story.today.date).toBe(true);
    expect(story.today.score).toBe(demo.score);
  });

  it("tells an honest short story with no own projects", () => {
    const empty = originStory({ ...demo, projects: [] });
    expect(empty.span).toBeNull();
    expect(empty.chapters.some((chapter) => chapter.kind === "empty")).toBe(true);
    expect(empty.chapters.some((chapter) => chapter.kind === "origin" || chapter.kind === "first-tech")).toBe(false);
  });

  it("ignores older forks, someone else's repos and README-only technologies", () => {
    const template = demo.projects[0];
    const padded: AnalysisResult = {
      ...structuredClone(demo),
      projects: [
        ...demo.projects,
        { ...template, name: "ancient-fork", classification: "fork", authoredShare: 1, createdAt: "2015-01-01T00:00:00Z", technologies: ["React", "Rust"], practices: { tests: true, ci: true } },
        { ...template, name: "team-project", classification: "original", authoredShare: 0.1, createdAt: "2015-02-01T00:00:00Z", technologies: ["React"], practices: { tests: true, ci: true } },
        { ...template, name: "readme-only", classification: "original", authoredShare: 1, createdAt: "2030-01-01T00:00:00Z", technologies: ["Kubernetes"], practices: { tests: false, ci: false } },
      ],
      technologies: [...demo.technologies, { name: "Kubernetes", category: "devops", strength: "weak", repos: ["readme-only"] }],
    };
    const result = originStory(padded);
    const text = JSON.stringify(result.chapters);
    expect(text).not.toMatch(/ancient-fork|team-project/);
    expect(text).not.toContain("Kubernetes");
    expect(result.chapters[0].repos).toEqual(story.chapters[0].repos);
    expect(result.chapters.find((chapter) => chapter.kind === "first-tests")).toEqual(story.chapters.find((chapter) => chapter.kind === "first-tests"));
  });
});

describe("article", () => {
  it("uses an before eight, eleven and eighteen", () => {
    expect([3, 8, 11, 18, 80, 12, 21, 100, 800].map(article)).toEqual(["A", "An", "An", "An", "An", "A", "A", "A", "An"]);
  });
});

describe("spanLabel", () => {
  it("reads naturally", () => {
    expect(spanLabel("2024-01-15", "2026-04-20")).toBe("2 years, 3 months");
    expect(spanLabel("2026-05-21", "2026-11-05")).toBe("5 months");
    expect(spanLabel("2026-05-21", "2026-06-01")).toBe("less than a month");
  });
});
