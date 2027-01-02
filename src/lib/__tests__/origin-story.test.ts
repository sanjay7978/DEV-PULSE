import { describe, expect, it } from "vitest";
import demoReport from "@/lib/__tests__/fixtures/sample-report.json";
import { article, chapterDate, chapterSize, countNote, originStory, spanLabel, storyWords, timeline, wantedMoments } from "@/lib/origin-story";
import type { MilestoneEvent, Milestones } from "@/lib/milestones";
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

  it("gives each proven technology one chapter, and never passes a creation date off as its date", () => {
    const techs = story.chapters.filter((chapter) => chapter.kind === "first-tech");
    const covered = techs.flatMap((chapter) => chapter.technologies);
    expect(new Set(covered).size).toBe(covered.length);
    expect(new Set(covered)).toEqual(new Set(own.flatMap((project) => project.technologies.filter((technology) => strong.has(technology) && technology !== "GitHub Actions"))));
    // No milestones were passed in, so nothing is dated and nothing is called the first.
    for (const chapter of techs) {
      expect(chapter.dateKind).toBe("undated");
      expect(chapter.title).not.toMatch(/first/i);
      expect(chapterDate(chapter).prefix).toBe("In a project started ");
      expect(chapter.technologies).toHaveLength(1);
    }
  });

  it("finds the biggest build", () => {
    const biggest = [...own].sort((a, b) => (b.commits ?? 0) - (a.commits ?? 0) || a.name.localeCompare(b.name))[0];
    const chapter = story.chapters.find((item) => item.kind === "biggest")!;
    expect(chapter.repos[0]).toBe(biggest.name);
    expect(chapterDate(chapter).prefix).toBe("Started ");
  });

  it("gives the busiest month a month, not its first day", () => {
    const peak = story.chapters.find((chapter) => chapter.kind === "peak-month")!;
    expect(chapterDate(peak).label).toMatch(/^[A-Z][a-z]+ \d{4}$/);
    expect(chapterDate(peak).dateTime).toMatch(/^\d{4}-\d{2}$/);
  });

  it("counts projects and new technologies per year, and ends at analyzedAt", () => {
    expect(story.eras.reduce((sum, era) => sum + era.projects, 0)).toBe(own.length);
    expect(story.eras.flatMap((era) => era.newTechnologies).length).toBe(0);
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

describe("originStory with commit dates", () => {
  const at = (date: string, commit = "a"): MilestoneEvent => ({ date, commit: commit.repeat(40) });
  const project = (name: string, createdAt: string, technologies: string[], practices = { tests: false, ci: false }) => ({ ...demo.projects[0], name, createdAt: `${createdAt}T12:00:00Z`, classification: "original" as const, authoredShare: 1, commits: 10, technologies, practices });
  const names = ["Next.js", "React", "Prisma", "Vitest", "GitHub Actions"];
  const report: AnalysisResult = {
    ...demo,
    meta: { ...demo.meta, analyzedAt: "2026-12-01T10:00:00Z" },
    activity: null,
    technologies: names.map((name) => ({ name, category: "frontend" as const, strength: "strong" as const, repos: [] })),
    projects: [
      project("older-app", "2026-06-22", ["Next.js", "React", "Prisma", "Vitest", "GitHub Actions"], { tests: true, ci: true }),
      project("newer-api", "2026-09-05", ["GitHub Actions"], { tests: true, ci: false }),
    ],
  };
  const dated: Milestones = {
    "older-app": { "tech:Next.js": at("2026-06-22"), "tech:React": at("2026-06-22"), "tech:Prisma": at("2026-06-29", "b"), "tech:Vitest": at("2026-10-15", "c"), tests: at("2026-10-15", "c"), ci: at("2026-10-17", "d") },
    "newer-api": { tests: at("2026-09-05", "e"), ci: at("2026-09-18", "f") },
  };
  const find = (milestones: Milestones, kind: string, technology?: string) => originStory(report, milestones).chapters.find((chapter) => chapter.kind === kind && (!technology || chapter.technologies.includes(technology)))!;

  it("uses the day it happened, and groups only what arrived together", () => {
    const techs = originStory(report, dated).chapters.filter((chapter) => chapter.kind === "first-tech");
    expect(techs.map((chapter) => [chapter.date, chapter.technologies])).toEqual([["2026-06-22", ["Next.js", "React"]], ["2026-06-29", ["Prisma"]], ["2026-10-15", ["Vitest"]]]);
    expect(techs.every((chapter) => chapter.dateKind === "day")).toBe(true);
    expect(techs.map((chapter) => chapter.title)).toEqual(["older-app starts out with Next.js and React", "Prisma joins older-app", "Vitest joins older-app"]);
    expect(techs[1].commit?.oid).toBe("b".repeat(40));
  });

  it("picks the first project by real date, not by creation order", () => {
    expect(find(dated, "first-tests")).toMatchObject({ date: "2026-09-05", repos: ["newer-api"], title: "newer-api has tests from day one" });
    // Its checks don't count today, so there is no proof to open, but the workflow was first.
    expect(find(dated, "first-ci")).toMatchObject({ date: "2026-09-18", repos: ["newer-api"], title: "newer-api gets its first workflow", proof: null });
  });

  it("shows the commit that added the most, and asks only for commits not read yet", () => {
    const moment = { message: "add prisma", snippet: null };
    const split = { ...dated, "older-app": { ...dated["older-app"], "tech:Prisma": { ...at("2026-06-22", "b"), moment } } };
    const chapter = find(split, "first-tech", "Prisma");
    expect(chapter.technologies).toEqual(["Next.js", "Prisma", "React"]);
    expect(chapter.commit).toEqual({ oid: "a".repeat(40), keys: ["tech:Next.js", "tech:React"], moment: null });
    const wanted = (milestones: Milestones) => wantedMoments(originStory(report, milestones)).map((want) => `${want.repo} ${want.commit[0]} ${want.keys}`);
    expect(wanted(dated)).toEqual(["older-app a tech:Next.js,tech:React", "older-app b tech:Prisma", "newer-api e tests", "newer-api f ci", "older-app c tech:Vitest"]);
    expect(wanted({ ...dated, "older-app": { ...dated["older-app"], "tech:Prisma": { ...at("2026-06-29", "b"), moment } } })).not.toContain("older-app b tech:Prisma");
    expect(wanted({})).toEqual([]);
  });

  it("gives every counted project a place: a chapter or one line, in date order", () => {
    const more = { ...report, projects: [...report.projects, project("side-b", "2026-07-02", []), project("side-a", "2026-07-01", []), project("zz-late", "2026-11-30", [])] };
    const story = originStory(more, dated);
    const items = timeline(story).flatMap((year) => year.items);
    const named = items.flatMap((item) => (item.type === "projects" ? item.projects.map((entry) => entry.name) : item.chapter.repos));
    expect(new Set(named)).toEqual(new Set(more.projects.map((entry) => entry.name)));
    expect(items.filter((item) => item.type === "projects").map((item) => item.type === "projects" && item.projects.map((entry) => entry.name))).toEqual([["side-a", "side-b"], ["zz-late"]]);
    expect(items.at(-1)).toMatchObject({ type: "chapter", chapter: { kind: "today" } });
    const dates = items.flatMap((item) => (item.type === "projects" ? item.projects.map((entry) => entry.date) : [item.chapter.date]));
    expect([...dates].sort()).toEqual(dates);
  });

  it("explains a smaller count than the report's, with parts that add up", () => {
    const shared = { ...project("team", "2026-03-01", []), authoredShare: 0.5 };
    const readme = project(demo.profile.username, "2026-03-01", []);
    const counted = { ...report, projects: [...report.projects, shared, readme], repoStats: { ...report.repoStats, original: 7 } };
    const { count } = originStory(counted);
    expect(count).toEqual({ counted: 2, original: 7, notRead: 3, shared: 1, profileReadme: 1 });
    expect(count.counted + count.notRead + count.shared + count.profileReadme).toBe(count.original);
    expect(countNote(count)).toBe("2 of 7 original repositories are in this story. Left out: 3 the analysis didn't read in detail, 1 where under 75% of the commits are this developer's and the profile README.");
    expect(countNote({ counted: 2, original: 2, notRead: 0, shared: 0, profileReadme: 0 })).toBeNull();
  });

  it("doesn't say first while another project's date is unknown", () => {
    for (const unknown of [{ tests: null }, {}] as Milestones[string][]) {
      const tests = find({ ...dated, "newer-api": unknown }, "first-tests");
      expect(tests).toMatchObject({ date: "2026-10-15", dateKind: "day", repos: ["older-app"], title: "Automated tests in older-app" });
      expect(tests.body).not.toMatch(/first/i);
    }
  });

  it("falls back to when the project started", () => {
    const prisma = find({}, "first-tech", "Prisma");
    expect(prisma).toMatchObject({ dateKind: "undated", commit: null, title: "Prisma in older-app" });
    expect(Object.values(chapterDate(prisma)).slice(0, 2).join("")).toBe("In a project started Jun 22, 2026");
  });

  it("starts a project at its earliest commit when the code is older than the repository", () => {
    const story = originStory(report, { ...dated, "newer-api": { tests: at("2026-05-02"), ci: at("2026-09-18") } });
    expect(story.chapters[0]).toMatchObject({ kind: "origin", date: "2026-05-02", repos: ["newer-api"] });
    expect(story.span?.from).toBe("2026-05-02");
  });

  it("ignores a commit from after the analysis", () => {
    expect(find({ "older-app": { ...dated["older-app"], "tech:Prisma": at("2027-03-01") } }, "first-tech", "Prisma").dateKind).toBe("undated");
  });

  it("counts new skills in the year they arrived, without promising years from skills alone", () => {
    const later = { ...report, meta: { ...report.meta, analyzedAt: "2027-02-01T10:00:00Z" } };
    const story = originStory(later, { ...dated, "older-app": { ...dated["older-app"], "tech:Vitest": at("2027-01-05") } });
    expect(story.eras.map((era) => [era.year, era.projects, era.newTechnologies])).toEqual([[2026, 2, ["Next.js", "React", "Prisma", "GitHub Actions"]], [2027, 0, ["Vitest"]]]);
    expect(storyWords(story).timeline).toBe("How it started");
  });
});

describe("the story's rhythm", () => {
  /** A year ending 2026-12-31, with contributions on the given days (counted back from the end, 0 = last day). */
  const story = (active: Record<number, number>, createdAt = "2026-02-01") => {
    const days = Array.from({ length: 365 }, (_, index) => active[364 - index] ?? 0);
    const projects = [{ ...demo.projects[0], name: "app", createdAt: `${createdAt}T00:00:00Z`, classification: "original" as const, authoredShare: 1, commits: 5, technologies: [], practices: { tests: false, ci: false } }];
    return originStory({ ...demo, meta: { ...demo.meta, analyzedAt: "2026-12-31T10:00:00Z" }, projects, activity: { from: "2026-01-01", to: "2026-12-31", days } });
  };
  const of = (active: Record<number, number>, kind: string, createdAt?: string) => story(active, createdAt).chapters.find((chapter) => chapter.kind === kind);
  // 2026-09-02 … 2026-10-02 is a 29-day gap; the comeback has 30 days after it.
  const gap = { 120: 2, 90: 1, 89: 4, 70: 3, 50: 9 };

  it("tells the longest quiet stretch and the comeback, with numbers from the calendar", () => {
    expect(of(gap, "quiet")).toMatchObject({ date: "2026-09-03", title: "It goes quiet", body: "Nothing on the contribution calendar from Sep 3 to Oct 1: 29 days, the longest gap since the first project." });
    expect(of(gap, "comeback")).toMatchObject({ date: "2026-10-02", title: "Back after 29 days", body: "8 contributions in the 30 days from here." });
    // Started before the calendar does, so only the last year can be vouched for.
    expect(of(gap, "quiet", "2024-05-01")!.body).toContain("the longest gap of the last year");
  });

  it("leaves out short gaps, gaps before the first project, and one that is still going", () => {
    expect(of({ 20: 1, 6: 1 }, "quiet")).toBeUndefined();
    expect(of({ 20: 1, 5: 1 }, "quiet")).toMatchObject({ body: expect.stringContaining("14 days") });
    // The 29 days came before this project, so the longest gap after it is told instead.
    expect(of(gap, "quiet", "2026-10-01")!.body).toContain("19 days");
    expect(of({ 60: 1, 59: 1 }, "quiet")).toBeUndefined();
    expect(of({}, "comeback")).toBeUndefined();
  });

  it("doesn't count days after the calendar ends", () => {
    expect(of({ 40: 1, 10: 1 }, "comeback")!.body).toBe("The first contribution since the gap.");
  });

  it("says nothing about ties it can't win", () => {
    const peak = of({ 100: 5, 50: 5 }, "peak-month")!;
    expect(peak.title).toMatch(/^Contributions peak in /);
    expect(peak.body).toBe("5 contributions. No other month of the last year had more.");
  });

  it("keeps one scene and every project on a seven-year history with 120 repos", () => {
    const projects = Array.from({ length: 120 }, (_, index) => ({ ...demo.projects[0], name: `repo-${index}`, createdAt: `${2020 + (index % 7)}-03-01T00:00:00Z`, classification: "original" as const, authoredShare: 1, commits: index + 1, technologies: [], practices: { tests: false, ci: false } }));
    const long = originStory({ ...demo, projects, activity: null });
    expect(long.chapters.filter((chapter) => chapterSize(chapter.kind) === "scene").map((chapter) => chapter.repos)).toEqual([["repo-119"]]);
    expect(new Set([...long.chapters.flatMap((chapter) => chapter.repos), ...long.others.map((project) => project.name)]).size).toBe(120);
  });

  it("gives one scene, cards for milestones and short entries for the rest", () => {
    expect(["biggest", "first-tech", "origin", "today", "quiet", "comeback", "streak", "peak-month"].map((kind) => chapterSize(kind as "biggest"))).toEqual(["scene", "card", "card", "card", "line", "line", "line", "line"]);
    const first = { ...demo.projects[0], name: "one", classification: "original" as const, authoredShare: 1, createdAt: "2026-02-01T00:00:00Z", commits: 9, technologies: [], practices: { tests: false, ci: false } };
    const biggest = (commits: number) => originStory({ ...demo, activity: null, projects: [first, { ...first, name: "two", createdAt: "2026-03-01T00:00:00Z", commits, image: "https://repository-images.githubusercontent.com/1/a" }] }).chapters.find((chapter) => chapter.kind === "biggest")!;
    expect(biggest(20)).toMatchObject({ title: "Then came the big one: two", body: "20 commits so far. No other project in this story has more.", build: { commits: 20, image: "https://repository-images.githubusercontent.com/1/a" } });
    expect(biggest(3)).toMatchObject({ title: "The first project became the biggest: one", build: { commits: 9, image: null } });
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
