import { describe, expect, it } from "vitest";
import demo from "@/lib/__tests__/fixtures/sample-report.json";
import { authorshipFor, checkResume, checkSkill, matchProjects, nameTokens, timelineFor } from "@/lib/resume-check";
import { type AnalysisResult, analysisResultSchema, type ResumeClaims, type ResumeProjectClaim } from "@/lib/schemas";

type Project = AnalysisResult["projects"][number];

function project(overrides: Partial<Project> & { name: string }): Project {
  return {
    url: `https://github.com/dev/${overrides.name}`,
    description: null,
    topics: [],
    createdAt: "2024-02-01T00:00:00Z",
    pushedAt: "2024-11-01T00:00:00Z",
    classification: "original",
    commits: 30,
    authoredShare: 1,
    technologies: [],
    practices: { tests: false, ci: false },
    ...overrides,
  };
}

const PROJECTS = [
  project({ name: "Fin-Track", description: "Personal finance tracker", technologies: ["Express.js", "React"], practices: { tests: true, ci: true } }),
  project({ name: "chat-server", description: "Realtime chat with websockets", technologies: ["Express.js", "Socket.IO"], authoredShare: 0.4 }),
  project({ name: "portfolio", technologies: ["Next.js", "React", "Tailwind CSS"], commits: 2 }),
  project({ name: "todo-tutorial", classification: "tutorial", technologies: ["React"] }),
];

/** The demo report with a small, controlled set of repos and technologies. */
const REPORT: AnalysisResult = analysisResultSchema.parse({
  ...demo,
  profile: { ...demo.profile, username: "dev" },
  technologies: [
    { name: "React", category: "frontend", strength: "strong", repos: ["Fin-Track", "portfolio", "todo-tutorial"] },
    { name: "Express.js", category: "backend", strength: "strong", repos: ["Fin-Track", "chat-server"] },
    { name: "Socket.IO", category: "backend", strength: "strong", repos: ["chat-server"] },
    { name: "Next.js", category: "frontend", strength: "strong", repos: ["portfolio"] },
    { name: "Tailwind CSS", category: "frontend", strength: "strong", repos: ["portfolio", "Fin-Track"] },
    { name: "Docker", category: "devops", strength: "weak", repos: ["chat-server"] },
    { name: "TypeScript", category: "language", strength: "strong", repos: ["Fin-Track", "chat-server"] },
  ],
  languageShare: { TypeScript: 90, CSS: 10 },
  projects: PROJECTS,
});

const claim = (name: string, overrides: Partial<ResumeProjectClaim> = {}): ResumeProjectClaim => ({ name, summary: "", technologies: [], year: null, endYear: null, ...overrides });

describe("checkSkill: how deep the evidence goes", () => {
  it.each([
    ["React", "production"], // 3 repos, two original, one with tests and CI
    ["Express", "production"],
    ["Next.js", "once"],
    ["Socket.io", "once"],
    ["Docker", "mentioned"],
    ["Kubernetes", "not-visible"],
    ["Leadership", "not-checkable"],
  ])("%s → %s", (skill, depth) => {
    expect(checkSkill(skill, REPORT).depth).toBe(depth);
  });

  it("explains a skill with no public code fairly, never as false", () => {
    expect(checkSkill("Redis", REPORT).note).toBe("Not visible on public GitHub (may come from private or work projects)");
  });
});

describe("matchProjects", () => {
  it("matches names across spelling styles", () => {
    expect(nameTokens("FinTrack App")).toEqual(["fin", "track"]);
    const matches = matchProjects([claim("FinTrack"), claim("Chat Server")], PROJECTS);
    expect(matches.get(0)).toMatchObject({ project: { name: "Fin-Track" }, confidence: "strong" });
    expect(matches.get(1)).toMatchObject({ project: { name: "chat-server" }, confidence: "strong" });
  });

  it("uses description and technologies for a near name", () => {
    const matches = matchProjects([claim("Realtime Chat", { summary: "Chat app with websockets", technologies: ["Socket.io", "Express"] })], PROJECTS);
    expect(matches.get(0)?.project.name).toBe("chat-server");
  });

  it("doesn't match an all-generic name without supporting technology", () => {
    expect(nameTokens("My Web App")).toEqual([]);
    expect(matchProjects([claim("My Web App", { technologies: ["Angular"] })], PROJECTS).size).toBe(0);
    expect(matchProjects([claim("Web App", { technologies: ["Socket.io", "Express"] })], PROJECTS).get(0)?.project.name).toBe("chat-server");
    expect(matchProjects([claim("Weather Dashboard")], PROJECTS).size).toBe(0);
  });

  it("still pairs a same-named project whose stack differs, so the difference is shown", () => {
    const resume = checkResume({ skills: [], projects: [claim("Portfolio Website", { technologies: ["Angular"] })], experience: [] }, REPORT, { source: "gemini", dropped: 0, limited: false, ignoredInstructions: 0 });
    expect(resume.projects[0].match?.repo).toBe("portfolio");
    expect(resume.projects[0].technologies).toEqual([{ name: "Angular", matchedAs: "Angular", status: "absent" }]);
    expect(resume.projects[0].backed).toBe(false);
  });

  it("uses each repo at most once", () => {
    const matches = matchProjects([claim("Fin Track"), claim("FinTrack v2")], PROJECTS);
    expect([...matches.values()].map((match) => match.project.name)).toEqual(["Fin-Track"]);
  });
});

describe("authorship and timeline", () => {
  it.each([
    [{ authoredShare: 0.9, commits: 40 }, "mostly-theirs"],
    [{ authoredShare: 0.75, commits: 8 }, "mostly-theirs"],
    [{ authoredShare: 0.4, commits: 20 }, "team"],
    [{ authoredShare: 0.1, commits: 20 }, "mostly-others"],
    [{ authoredShare: 1, commits: 2 }, "too-few-commits"],
    [{ authoredShare: null, commits: 20 }, "unknown"],
    [{ classification: "fork" as const }, "fork"],
    [{ classification: "tutorial" as const }, "tutorial"],
  ])("%o → %s", (overrides, status) => {
    expect(authorshipFor(project({ name: "x", ...overrides })).status).toBe(status);
  });

  it("flags a repo created after the resume's date, softly", () => {
    const timeline = timelineFor(claim("X", { year: 2023 }), project({ name: "x", createdAt: "2026-03-10T00:00:00Z", pushedAt: "2026-04-01T00:00:00Z" }));
    expect(timeline).toEqual({ status: "mismatch", text: "Resume dates it 2023; the repo was created in Mar 2026 (it may have been uploaded later)" });
  });

  it("accepts activity that fits, and skips projects without dates", () => {
    expect(timelineFor(claim("X", { year: 2024 }), project({ name: "x" }))?.status).toBe("consistent");
    expect(timelineFor(claim("X", { year: 2022, endYear: 2024 }), project({ name: "x" }))?.status).toBe("consistent");
    expect(timelineFor(claim("X", { year: 2026 }), project({ name: "x", pushedAt: "2024-05-01T00:00:00Z" }))?.status).toBe("mismatch");
    expect(timelineFor(claim("X"), project({ name: "x" }))).toBeNull();
  });
});

describe("checkResume", () => {
  const claims: ResumeClaims = {
    skills: ["React", "ReactJS", "Express", "Kubernetes", "Docker", "Leadership"],
    projects: [
      claim("FinTrack", { year: 2024, technologies: ["React", "Express", "GraphQL", "Automated tests"] }),
      claim("Chat Server", { technologies: ["Socket.io"] }),
      claim("Weather Dashboard", { technologies: ["Vue"] }),
    ],
    experience: [{ title: "SDE Intern", organization: "Acme", kind: "internship", startYear: 2025, endYear: 2025 }],
  };
  const result = checkResume(claims, REPORT, { source: "gemini", dropped: 0, limited: false, ignoredInstructions: 0 }, "dev");

  it("groups skills, counting a skill written two ways once", () => {
    expect(result.skills.backed.map((skill) => skill.name)).toEqual(["React", "Express"]);
    expect(result.skills.notVisible.map((skill) => skill.name)).toEqual(["Docker", "Kubernetes"]);
    expect(result.skills.notCheckable.map((skill) => skill.name)).toEqual(["Leadership"]);
  });

  it("checks each project's technologies in its own repo", () => {
    const fin = result.projects[0];
    expect(fin.match?.repo).toBe("Fin-Track");
    expect(fin.technologies.map((item) => `${item.name}:${item.status}`)).toEqual(["React:in-code", "Express:in-code", "GraphQL:absent", "Automated tests:in-code"]);
    expect(fin.backed).toBe(true);
    // Someone else wrote most of chat-server's commits: matched, but not counted as their own work.
    expect(result.projects[1].authorship?.status).toBe("team");
    expect(result.projects[1].backed).toBe(true);
    expect(result.projects[2]).toMatchObject({ match: null, backed: false });
  });

  it("lists strong skills the resume leaves out (used in 2+ repos)", () => {
    expect(result.missingFromResume.map((item) => item.name)).toEqual(["Tailwind CSS", "TypeScript"]);
  });

  it("summarizes without an honesty score", () => {
    expect(result.summary).toEqual({ checkable: 7, backed: 4, notVisible: 3, notCheckable: 2 });
  });

  it("asks about the gaps: missing project, team project, invisible skills", () => {
    const questions = result.interviewQuestions.map((item) => item.question);
    expect(questions[0]).toMatch(/couldn't find Weather Dashboard/);
    expect(questions[1]).toMatch(/Chat Server has several contributors/);
    expect(questions.some((question) => question.includes("Kubernetes"))).toBe(true);
    expect(questions.length).toBeLessThanOrEqual(6);
  });

  it("adversarial: claiming everything never makes anything backed without code", () => {
    const stuffed = checkResume(
      { skills: ["Kubernetes", "Rust", "Go", "TensorFlow", "AWS", "Terraform", "GraphQL", "Kafka"], projects: [], experience: [] },
      REPORT,
      { source: "gemini", dropped: 0, limited: false, ignoredInstructions: 0 },
    );
    expect(stuffed.skills.backed).toEqual([]);
    expect(stuffed.summary.backed).toBe(0);
  });
});
