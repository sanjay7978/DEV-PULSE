import { describe, expect, it } from "vitest";
import demoReport from "@/lib/__tests__/fixtures/sample-report.json";
import { scoreForRole } from "@/engine/roles";
import { allowedClaim, parseClaim } from "@/lib/proof";
import { briefData, briefProjects, briefTrend, recruiterResumeSchema, resumeEvidence } from "@/lib/recruiter-brief";
import { checkResume } from "@/lib/resume-check";
import { analysisResultSchema, type ScoreSnapshot } from "@/lib/schemas";

const report = analysisResultSchema.parse(demoReport);

const check = checkResume(
  {
    skills: ["Python", "React", "Kubernetes", "Leadership"],
    projects: [{ name: "Kernel Log Analyzer", summary: "Secret internal summary", technologies: ["Python", "pytest"], year: 2026, endYear: null }],
    experience: [{ title: "Intern", organization: "Private Corp", kind: "internship", startYear: 2025, endYear: 2025 }],
  },
  report,
  { source: "gemini", dropped: 0, limited: false, ignoredInstructions: 0 },
  report.profile.username,
);

describe("resumeEvidence", () => {
  const evidence = resumeEvidence(check);

  it("keeps only what the brief shows", () => {
    expect(Object.keys(evidence).sort()).toEqual(["backed", "notVisible", "projects", "summary"]);
    expect(Object.keys(evidence.summary).sort()).toEqual(["backed", "checkable", "notVisible"]);
    expect(Object.keys(evidence.projects[0]).sort()).toEqual(["authorship", "backed", "confidence", "name", "repo", "url"]);
  });

  it("never keeps experience, interview questions or project summaries", () => {
    const text = JSON.stringify(evidence);
    expect(text).not.toContain("Private Corp");
    expect(text).not.toContain("Secret internal summary");
    expect(text).not.toContain("question");
  });

  it("round-trips through its schema", () => {
    expect(recruiterResumeSchema.parse(JSON.parse(JSON.stringify(evidence)))).toEqual(evidence);
    expect(evidence.backed.map((skill) => skill.name)).toContain("Python");
    expect(evidence.notVisible).toContain("Kubernetes");
  });
});

describe("briefProjects", () => {
  const projects = briefProjects(report, "/report/sanjay7978");

  it("shows at most three of the user's own original projects, never forks, tutorials or the profile repo", () => {
    expect(projects.length).toBeGreaterThan(0);
    expect(projects.length).toBeLessThanOrEqual(3);
    for (const project of projects) {
      const source = report.projects.find((item) => item.name === project.name)!;
      expect(source.classification).toBe("original");
      expect(project.name.toLowerCase()).not.toBe("sanjay7978");
    }
  });

  it("links only to proofs the report makes", () => {
    for (const project of projects) {
      for (const proof of project.proofs) {
        const [, hash] = proof.href.split("#proof=");
        const [repo, key] = hash.split(":").map(decodeURIComponent);
        expect(repo).toBe(project.name);
        expect(allowedClaim(report, repo, parseClaim(key)!)).toBe(true);
      }
    }
  });
});

describe("briefData", () => {
  it("adds the role score only for a specific role", () => {
    expect(briefData(report, { role: "general", resume: null, resumeCheckedAt: null, history: [] }).role).toBeNull();
    const ml = briefData(report, { role: "ml", resume: null, resumeCheckedAt: null, history: [] }).role;
    expect(ml?.score).toBe(scoreForRole({ categories: report.scoring.categories, skillCoverage: report.skillCoverage }, "ml").score);
  });

  it("carries the resume part only with its date", () => {
    const evidence = resumeEvidence(check);
    expect(briefData(report, { role: "general", resume: evidence, resumeCheckedAt: null, history: [] }).resume).toBeNull();
    expect(briefData(report, { role: "general", resume: evidence, resumeCheckedAt: "2026-12-01T00:00:00.000Z", history: [] }).resume?.summary).toEqual(evidence.summary);
  });
});

describe("briefTrend", () => {
  const snap = (analyzedAt: string, score: number, scoringVersion = "v1"): ScoreSnapshot => ({ analyzedAt, score, scoringVersion, categories: {}, technologies: [], originalRepos: 1 });

  it("needs two comparable analyses", () => {
    expect(briefTrend([])).toBeNull();
    expect(briefTrend([snap("2026-10-01T00:00:00Z", 70)])).toBeNull();
    expect(briefTrend([snap("2026-10-01T00:00:00Z", 70, "old"), snap("2026-11-01T00:00:00Z", 75)])).toBeNull();
  });

  it("says how far the score moved", () => {
    expect(briefTrend([snap("2026-10-01T12:00:00Z", 70), snap("2026-11-01T12:00:00Z", 75)])).toBe("Up 5 since Oct 1, 2026.");
  });
});
