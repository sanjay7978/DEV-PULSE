import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TECH_RULES } from "@/engine/rules";
import demo from "@/lib/__tests__/fixtures/sample-report.json";
import { canonicalizeRequirement, extractRequirementsByRules, matchJob } from "@/lib/job-match";
import { analysisResultSchema, type AnalysisResult, type JobRequirement } from "@/lib/schemas";
import { buildRoadmap, markTargets, proofRule, profileEcosystem, roadmapMarkdown, simulateDone, upgradeTarget } from "@/lib/skill-roadmap";

const report = analysisResultSchema.parse(demo);
const JD = extractRequirementsByRules(readFileSync("src/lib/__tests__/fixtures/ai-engineer-jd.txt", "utf8"));
const ON_RESUME = new Set(["React", "PostgreSQL", "Python", "Containerization", "Kubernetes"]);
const requirements = (base: AnalysisResult = report, list: JobRequirement[] = JD) => markTargets(list.map((item) => ({ ...item, onResume: ON_RESUME.has(item.name) })), base);
const roadmap = (base: AnalysisResult = report) => buildRoadmap(requirements(report), base, { fromResume: true });
const req = (name: string, importance: JobRequirement["importance"] = "required", kind: JobRequirement["kind"] = "technology"): JobRequirement => ({ name, importance, kind });

/** The demo report with extra code evidence, as if the user had pushed it. */
function withTechnology(name: string): AnalysisResult {
  const rule = TECH_RULES.find((item) => item.name === name)!;
  const technologies = report.technologies.filter((item) => item.name !== name);
  return { ...report, technologies: [...technologies, { name, category: rule.category, strength: "strong", repos: ["new-repo"] }] };
}

describe("buildRoadmap", () => {
  it("turns the sample job's gaps into ordered milestones", () => {
    const { milestones } = roadmap();
    expect(milestones.map((milestone) => [milestone.kind, milestone.items.map((item) => item.name)])).toEqual([
      ["upgrade", ["Continuous integration", "Containerization"]],
      ["prove", ["Kubernetes"]],
      ["build", ["AWS"]],
      ["build", ["LangChain"]],
      ["language", ["Rust"]],
    ]);
    expect(milestones[0].title).toBe("Make kernel-log-root-cause-analyzer production-ready");
    expect(milestones[1].title).toBe("Back up your resume: Kubernetes");
    // "OpenAI or Anthropic": OpenAI is already in code, so Anthropic isn't a milestone.
    expect(milestones.flatMap((milestone) => milestone.items.map((item) => item.name))).not.toContain("Anthropic");
  });

  it("plans one item for \"X or Y\", and counts it done when either shows up", () => {
    const marked = markTargets([{ ...req("Jest or Playwright"), onResume: false }], report);
    const items = buildRoadmap(marked, report).milestones.flatMap((milestone) => milestone.items.map((item) => item.name));
    expect(items).toHaveLength(1);
    expect(matchJob([req("Jest or Playwright")], withTechnology("Playwright")).requirements[0].status).toBe("demonstrated");
  });

  it("only plans for what's missing and detectable", () => {
    const planned = roadmap().milestones.flatMap((milestone) => milestone.items.map((item) => item.name));
    for (const name of ["React", "PostgreSQL", "TypeScript"]) expect(planned).not.toContain(name);
    const marked = markTargets([{ ...req("3+ years of experience", "required", "other"), onResume: false }, { ...req("Git", "required", "practice"), onResume: false }], report);
    expect(marked.every((item) => !item.target)).toBe(true);
    expect(buildRoadmap(marked, report).milestones).toEqual([]);
  });

  it("upgrades an original repo that's mostly theirs, never a fork, tutorial or someone else's work", () => {
    const target = upgradeTarget(report, ["ci"])!;
    expect(target.classification).toBe("original");
    expect(target.authoredShare === null || target.authoredShare >= 0.75).toBe(true);
    expect(target.name).not.toBe(report.profile.username);
    expect(["Netflix-Clone", "Game-Verse", "StudySync", "ai-study-planner"]).not.toContain(target.name);
  });

  it("projects the fit rising at every station, matching a re-run of the job match", () => {
    const { milestones, now, done } = roadmap();
    const fits = [now.fit, ...milestones.map((milestone) => milestone.fitAfter)];
    for (let index = 1; index < fits.length; index += 1) expect(fits[index]!).toBeGreaterThanOrEqual(fits[index - 1]!);
    expect(now.fit).toBe(matchJob(JD, report).fitScore);
    expect(done.fit).toBe(100);
    expect(done.required.demonstrated).toBe(done.required.assessable);
    expect(done.backed!).toBeGreaterThan(now.backed!);
  });

  it("marks a milestone done only when the code shows it", () => {
    // LangChain alone: in progress; LangChain and Anthropic in code: done.
    const ai = (base: AnalysisResult) => buildRoadmap(requirements(report), base).milestones.find((milestone) => milestone.title.includes("AI tool"))!;
    expect(ai(report).status).toBe("in-progress");
    const both = { ...withTechnology("LangChain"), technologies: [...withTechnology("LangChain").technologies.filter((item) => item.name !== "Anthropic"), { name: "Anthropic", category: "ai" as const, strength: "strong" as const, repos: ["new-repo"] }] };
    const done = ai(both);
    expect(done.status).toBe("done");
    expect(done.items.every((item) => item.repos.includes("new-repo"))).toBe(true);
  });

  it("never counts a README mention as done", () => {
    // AWS is only named in a README in the demo report.
    const aws = roadmap().milestones.find((milestone) => milestone.items.some((item) => item.name === "AWS"))!;
    expect(aws.items[0].status).toBe("mentioned");
    expect(aws.status).toBe("in-progress");
  });

  it("is deterministic", () => {
    expect(roadmap()).toEqual(roadmap());
  });
});

describe("proof rules", () => {
  it("come from the engine's own tables", () => {
    expect(proofRule(canonicalizeRequirement(req("LangChain")), "npm")).toBe("`langchain` in package.json, or `langchain` in requirements.txt or pyproject.toml");
    expect(proofRule(canonicalizeRequirement(req("AWS")), "python")).toMatch(/^`boto3` in requirements\.txt/);
    expect(proofRule(canonicalizeRequirement(req("Kubernetes")), "npm")).toBe("`k8s` or `helm` at the repo root");
    expect(proofRule(canonicalizeRequirement(req("CI/CD", "required", "practice")), "npm")).toMatch(/\.github\/workflows/);
    expect(proofRule(canonicalizeRequirement(req("Rust", "required", "language")), "npm")).toBe("Rust reaches 5% of your public code");
    expect(proofRule(canonicalizeRequirement(req("NoSQL")), "npm")).toMatch(/^Any of MongoDB, Redis and Firebase; for MongoDB: /);
  });

  it("follow the profile's ecosystem", () => {
    expect(profileEcosystem(report)).toBe("npm");
    expect(profileEcosystem({ languageShare: { Python: 70, JavaScript: 10 } })).toBe("python");
  });
});

it("simulates evidence without touching the real report", () => {
  const before = JSON.stringify(report);
  const next = simulateDone(report, [req("LangChain"), req("Rust", "required", "language"), req("CI", "required", "practice")]);
  expect(JSON.stringify(report)).toBe(before);
  expect(next.technologies.find((item) => item.name === "LangChain")?.strength).toBe("strong");
  expect(next.languageShare.Rust).toBe(5);
});

it("writes a Markdown checklist", () => {
  const text = roadmapMarkdown("AI Engineer", "sanjay7978", roadmap());
  expect(text).toMatch(/^# AI Engineer/);
  expect(text).toContain("## [ ] 1. Make kernel-log-root-cause-analyzer production-ready (M)");
  expect(text).toContain("## [~] 4. Build a small AI tool with LangChain (M)");
});
