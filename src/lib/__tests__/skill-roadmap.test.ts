import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { NOW, repo } from "@/engine/__tests__/fixtures";
import { CI_FRESH_DAYS, ciProof, MIN_TEST_FILES, needsImport, PYTHON_MODULES, testProof } from "@/engine/evidence";
import { extractRepoFacts } from "@/engine/facts";
import { TECH_RULES } from "@/engine/rules";
import demo from "@/lib/__tests__/fixtures/sample-report.json";
import { canonicalizeRequirement, extractRequirementsByRules, matchJob } from "@/lib/job-match";
import { analysisResultSchema, type AnalysisResult, type JobRequirement } from "@/lib/schemas";
import { buildRoadmap, markTargets, proofRule, profileEcosystem, roadmapMarkdown, simulateDone, suitsProject, upgradeTarget } from "@/lib/skill-roadmap";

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
    const ai = (base: AnalysisResult) => buildRoadmap(requirements(report), base).milestones.find((milestone) => milestone.title.includes("AI tool"))!;
    expect(ai(report).status).toBe("todo");
    const both = { ...withTechnology("LangChain"), technologies: [...withTechnology("LangChain").technologies.filter((item) => item.name !== "Anthropic"), { name: "Anthropic", category: "ai" as const, strength: "strong" as const, repos: ["new-repo"] }] };
    const done = ai(both);
    expect(done.status).toBe("done");
    expect(done.items.every((item) => item.repos.includes("new-repo"))).toBe(true);
  });

  it("never counts a README mention as done", () => {
    // AWS is only named in a README in the demo report.
    const aws = roadmap().milestones.find((milestone) => milestone.items.some((item) => item.name === "AWS"))!;
    expect(aws.items[0].status).toBe("mentioned");
    expect(aws.status).toBe("todo");
    expect(aws.items[0].started).toBe(false);
  });

  it("is deterministic", () => {
    expect(roadmap()).toEqual(roadmap());
  });
});

it("calls a milestone in progress only when there is some real code", () => {
  const some = { ...report, languageShare: { ...report.languageShare, Rust: 2 } };
  const rust = (base: AnalysisResult) => buildRoadmap(markTargets([{ ...req("Rust", "required", "language"), onResume: false }], base), base).milestones[0];
  expect(rust(report).status).toBe("todo");
  expect(rust(some).status).toBe("in-progress");
  expect(rust(some).items[0].started).toBe(true);
});

describe("suitable projects", () => {
  const base = report.projects.find((project) => project.name === "DriveEase")!;
  const project = (technologies: string[], name = "shop") => ({ ...base, name, commits: 20, authoredShare: 1, technologies });
  const suits = (technology: string, technologies: string[]) => suitsProject(technology, project(technologies), report);
  const prove = (name: string, projects: AnalysisResult["projects"]) => {
    const own = { ...report, projects, technologies: [] };
    return buildRoadmap(markTargets([{ ...req(name), onResume: true }], own), own, { fromResume: true }).milestones[0];
  };

  it("needs a reason in the project itself", () => {
    expect(suits("Kubernetes", ["Next.js", "Vercel", "Docker"])).toBe(false);
    expect(suits("Kubernetes", ["Express.js"])).toBe(false);
    expect(suits("Kubernetes", ["Express.js", "Docker"])).toBe(true);
    expect(suits("MongoDB", ["Express.js", "PostgreSQL"])).toBe(false);
    expect(suits("MongoDB", ["Express.js"])).toBe(true);
    expect(suits("Prisma", ["Express.js", "PostgreSQL"])).toBe(true);
    expect(suits("Prisma", ["Express.js", "PostgreSQL", "Drizzle"])).toBe(false);
    expect(suits("LangChain", ["Express.js", "OpenAI"])).toBe(true);
    expect(suits("LangChain", ["Express.js"])).toBe(false);
    expect(suits("Vue", ["React"])).toBe(false);
    expect(suits("Jest", ["React", "Vitest"])).toBe(false);
    expect(suits("Playwright", ["React", "Vitest"])).toBe(true);
  });

  it("never crosses package worlds", () => {
    expect(suits("pytest", ["React"])).toBe(false);
    expect(suits("SQLAlchemy", ["Express.js", "PostgreSQL"])).toBe(false);
  });

  it("puts a resume claim in a project that calls for it, or says none does", () => {
    const fits = prove("MongoDB", [project(["Express.js"])]);
    expect(fits.where?.repo).toBe("shop");
    expect(fits.effort).toBe("S");
    const none = prove("Kubernetes", [project(["Next.js", "Vercel"])]);
    expect(none.where).toBeNull();
    expect(none.effort).toBe("M");
    expect(none.steps.join(" ")).toMatch(/Don't add it to one just for show.*take it off your resume/);
    expect(none.steps.join(" ")).not.toContain("shop");
  });

  it("doesn't add a second test runner to a project that has one", () => {
    const own = { ...report, projects: [project(["React", "Vitest"])], technologies: [] };
    const plan = (name: string) => buildRoadmap(markTargets([{ ...req(name), onResume: false }], own), own).milestones[0];
    expect(plan("Jest")).toMatchObject({ kind: "build", where: null });
    expect(plan("Playwright")).toMatchObject({ kind: "upgrade", where: { repo: "shop" } });
  });
});

describe("Fix my profile", () => {
  const step = (name: string, kind: "docker" | "ci" | "license") => ({
    repo: name, url: `https://github.com/sanjay7978/${name}`, branch: "main", kind, ecosystem: "node" as const, effortMinutes: 10, gain: 1, scoreAfter: 60, signals: [], file: null,
  });
  const withPlan = (...steps: Array<ReturnType<typeof step>>) => analysisResultSchema.parse({ ...report, fixPlan: { before: 59, after: 60, steps } });
  const upgrade = (base: AnalysisResult) => roadmap(base).milestones.find((milestone) => milestone.kind === "upgrade")!;

  it("sends repo fixes it covers there, for the same repo, and keeps the rest", () => {
    const milestone = upgrade(withPlan(step("DriveEase", "docker"), step("DriveEase", "license")));
    expect(milestone.where?.repo).toBe("DriveEase");
    expect(milestone.fixes).toEqual(["docker"]);
    expect(milestone.steps[0]).toBe("Follow Fix my profile for DriveEase: Docker. It has the exact change to make.");
    expect(milestone.steps.join(" ")).not.toContain("Add a `Dockerfile`");
    expect(milestone.steps.join(" ")).toContain("GitHub Actions workflow");
  });

  it("adds no link when it has nothing ready for these gaps", () => {
    expect(upgrade(report).fixes).toEqual([]);
    expect(upgrade(withPlan(step("DriveEase", "license"))).fixes).toEqual([]);
  });
});

describe("proof rules match the scoring engine", () => {
  const SOURCES = ["src/a", "src/b", "src/c"];
  /** What the words tell someone to commit: a listed package (imported or not) or a root file. */
  function follow(text: string, imported: boolean) {
    const python = text.includes("requirements.txt");
    const listed = /`([^`]+)` (?:package )?in (?:package\.json|requirements)/.exec(text)?.[1]?.replace("/*", "/core");
    const files = [...(/((?:`[^`]+`(?: or )?)+) at the repo root/.exec(text)?.[1] ?? "").matchAll(/`([^`]+)`/g)].map((match) => match[1].replace("*.", "main."));
    const extension = python ? "py" : "ts";
    const samples = (module: string | null) => Object.fromEntries(SOURCES.map((path) => [`${path}.${extension}`, module ? (python ? `import ${module}\n` : `import x from "${module}";\n`) : "value = 1\n"]));
    const attempts = [];
    if (listed) {
      attempts.push(repo({
        files: python ? { requirementsTxt: `${listed}\n` } : { packageJson: JSON.stringify({ dependencies: { [listed]: "1.0.0" } }) },
        tree: SOURCES.map((path) => ({ path: `${path}.${extension}`, size: 200 })),
        samples: samples(imported ? (python ? (PYTHON_MODULES[listed] ?? listed.replace(/-/g, "_")) : listed) : null),
      }));
    }
    return { packages: attempts, files: files.map((name) => repo({ rootEntries: [{ name, type: "blob" }] })) };
  }

  const detectable = TECH_RULES.filter((rule) => rule.npm || rule.python || rule.files);
  it.each(detectable.flatMap((rule) => (["npm", "python"] as const).map((ecosystem) => ({ name: rule.name, ecosystem, rule }))))("$name ($ecosystem): doing what it says earns credit", ({ name, ecosystem, rule }) => {
    const text = proofRule({ type: "technology", name }, ecosystem);
    const done = follow(text, true);
    expect([...done.packages, ...done.files].length).toBeGreaterThan(0);
    for (const attempt of [...done.packages, ...done.files]) expect([...extractRepoFacts(attempt).strongTech.keys()], text).toContain(name);
    if (done.packages.length === 0) return;
    // Listing a library without using it earns nothing, and the words say so.
    expect(text.includes("imported in your source code"), text).toBe(needsImport(rule));
    if (needsImport(rule)) expect([...extractRepoFacts(follow(text, false).packages[0]).strongTech.keys()]).not.toContain(name);
  });

  it("never plans for a technology the engine can't detect", () => {
    const [spring] = markTargets([{ ...req("Spring Boot"), onResume: false }], report);
    expect(spring.target).toBe(false);
    const [either] = markTargets([{ ...req("Spring Boot or Django"), onResume: false }], report);
    expect(buildRoadmap([either], report).milestones[0].items[0].via).toBe("Django");
  });

  it("tests: the stated number of real test files, and no fewer", () => {
    expect(proofRule({ type: "practice", signalId: "tests", name: "Tests" }, "npm")).toContain(`At least ${MIN_TEST_FILES} test files with real test cases`);
    const withTests = (count: number) => {
      const paths = Array.from({ length: count }, (_, index) => `tests/t${index}.test.ts`);
      return testProof(repo({ tree: [...paths, "src/a.ts"].map((path) => ({ path, size: 200 })), samples: Object.fromEntries(paths.map((path) => [path, 'import { a } from "../src/a";\nit("works", () => { expect(a(1)).toBe(2); });'])) }), []).value;
    };
    expect(withTests(MIN_TEST_FILES - 1)).toBe(0);
    expect(withTests(MIN_TEST_FILES)).toBeGreaterThan(0);
  });

  it.each(["npm", "python"] as const)("CI (%s): the stated step counts when it passed recently, and a renamed one doesn't", (ecosystem) => {
    const text = proofRule({ type: "practice", signalId: "ci", name: "CI" }, ecosystem);
    expect(text).toContain(`last ${CI_FRESH_DAYS} days`);
    const command = /`run: ([^`]+)`/.exec(text)![1];
    const state = (stepName: string | null, daysAgo: number) => {
      const step = stepName ? `      - name: ${stepName}\n        run: ${command}\n` : `      - run: ${command}\n`;
      const passed = stepName ?? `Run ${command}`;
      return ciProof(
        repo({ files: { workflows: { "ci.yml": `jobs:\n  test:\n    steps:\n${step}` } }, head: { oid: "a".repeat(40), committedAt: new Date(NOW.getTime() - daysAgo * 86_400_000).toISOString(), passingSteps: { ".github/workflows/ci.yml": [passed] } } }),
        ["ci.yml"],
        NOW,
      ).state;
    };
    expect(state(null, 1)).toBe("passing");
    expect(state("Unit tests", 1)).not.toBe("passing");
    expect(state(null, CI_FRESH_DAYS + 1)).toBe("stale");
  });

  it("speaks the language of the project it names", () => {
    const upgrade = roadmap().milestones[0];
    expect(upgrade.where?.repo).toBe("kernel-log-root-cause-analyzer");
    expect(upgrade.items[0].rule).toContain("run: pytest");
  });
});

describe("proof rules", () => {
  it("come from the engine's own tables", () => {
    expect(proofRule(canonicalizeRequirement(req("LangChain")), "npm")).toBe("`langchain` in package.json and imported in your source code");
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
  expect(text).toContain("## [ ] 4. Build a small AI tool with LangChain (M)");
});
