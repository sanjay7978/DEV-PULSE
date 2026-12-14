import { analyzeProfile, SCORING_VERSION } from "@/engine";
import type { EngineResult, EvidenceSource, ProfileInput, RepoInput, RootEntry } from "@/engine/types";

/**
 * "Try to fool it": a fake repository built in the browser and scored by the
 * real engine (the same `analyzeProfile` that scores real profiles). Pure and
 * deterministic: a fixed clock, fixed dates, no network.
 */

export const LAB_NOW = new Date("2026-10-15T12:00:00Z");
export const LAB_VERSION = SCORING_VERSION;
const LOGIN = "you";

export interface LabState {
  name: string;
  readme: string;
  topics: string;
  /** One npm package per line. */
  dependencies: string;
  testScript: string;
  dockerfile: boolean;
  testsFolder: boolean;
  workflow: boolean;
  tsconfig: boolean;
  fork: boolean;
  authoredCommits: number;
  totalCommits: number;
  /** The test files contain test cases (an empty folder when false). */
  testCases: boolean;
  /** The workflow's latest run passed. */
  ciPasses: boolean;
  /** The source files import the dependencies. */
  importsDependencies: boolean;
  /** A .env file is committed. */
  envFile: boolean;
}

export const EMPTY_STATE: LabState = {
  name: "my-project",
  readme: "",
  topics: "",
  dependencies: "",
  testScript: "",
  dockerfile: false,
  testsFolder: false,
  workflow: false,
  tsconfig: false,
  fork: false,
  authoredCommits: 30,
  totalCommits: 30,
  testCases: true,
  ciPasses: true,
  importsDependencies: true,
  envFile: false,
};

const lines = (text: string) =>
  text
    .split(/[\n,]+/)
    .map((item) => item.trim())
    .filter(Boolean);

/** A CI workflow the engine accepts: it runs a command. */
const WORKFLOW = "name: CI\non: [push]\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - uses: actions/setup-node@v4\n      - run: npm ci\n      - run: npm test\n";

/** The lab's state as the one repository of a profile. */
export function labRepo(state: LabState): RepoInput {
  const name = state.name.trim() || "my-project";
  const dependencies = Object.fromEntries(lines(state.dependencies).slice(0, 40).map((dependency) => [dependency, "^1.0.0"]));
  const packageJson = JSON.stringify({ name, dependencies, scripts: state.testScript.trim() ? { test: state.testScript.trim() } : {} });
  const root: RootEntry[] = [
    { name: "README.md", type: "blob" },
    { name: "package.json", type: "blob" },
    { name: "src", type: "tree" },
    ...(state.dockerfile ? [{ name: "Dockerfile", type: "blob" as const }] : []),
    ...(state.testsFolder ? [{ name: "tests", type: "tree" as const }] : []),
    ...(state.workflow ? [{ name: ".github", type: "tree" as const }] : []),
    ...(state.tsconfig ? [{ name: "tsconfig.json", type: "blob" as const }] : []),
    ...(state.envFile ? [{ name: ".env", type: "blob" as const }] : []),
  ];
  const total = Math.max(1, Math.round(state.totalCommits));
  const authored = Math.min(total, Math.max(0, Math.round(state.authoredCommits)));
  // The proof the engine reads: a file tree, the files it samples, and the latest runs.
  const imports = state.importsDependencies ? Object.keys(dependencies).map((dependency) => `import ${dependency.replace(/\W/g, "_")} from "${dependency}";`).join("\n") : "";
  const sources = ["src/index.js", "src/app.js", "src/routes.js", "src/db.js"];
  const tests = state.testsFolder && state.testCases ? ["tests/app.test.js", "tests/routes.test.js", "tests/db.test.js"] : [];
  const realTest = 'import { describe, expect, it } from "vitest";\nimport { part1 } from "../src/app.js";\n\ndescribe("app", () => {\n  it("adds an expense", () => {\n    expect(part1()).toBe(1);\n  });\n});\n';
  const recentCommits = Array.from({ length: Math.min(total, 10) }, (_, index) => ({
    at: new Date(Date.parse("2026-10-01T00:00:00Z") - index * 3 * 86_400_000).toISOString(),
    message: `Add expense category filter step ${index + 1}`,
    author: index < Math.round((authored / total) * 10) ? LOGIN : "someone-else",
    ci: state.workflow ? (state.ciPasses ? ("success" as const) : ("failure" as const)) : null,
  }));
  return {
    name,
    url: `https://github.com/${LOGIN}/${name}`,
    description: null,
    homepageUrl: null,
    isFork: state.fork,
    isArchived: false,
    isTemplate: false,
    isEmpty: false,
    diskUsageKb: 400,
    stars: 0,
    forks: 0,
    createdAt: "2026-03-01T00:00:00Z",
    pushedAt: "2026-10-01T00:00:00Z",
    primaryLanguage: state.tsconfig ? "TypeScript" : "JavaScript",
    license: null,
    topics: lines(state.topics).map((topic) => topic.toLowerCase().replace(/\s+/g, "-")).slice(0, 20),
    languages: state.tsconfig ? { TypeScript: 40_000 } : { JavaScript: 40_000 },
    rootEntries: root,
    commitCount: total,
    authoredCommitCount: authored,
    files: { readme: state.readme, packageJson, workflows: state.workflow ? { "ci.yml": WORKFLOW } : {} },
    tree: [...sources, ...tests].map((path) => ({ path, size: 1_200 })),
    samples: {
      ...Object.fromEntries(sources.map((path, index) => [path, `${index === 0 ? imports : ""}\nexport function part${index}() { return ${index}; }\n`])),
      ...Object.fromEntries(tests.map((path) => [path, realTest])),
    },
    recentCommits,
    earlyAuthoredCommits: 0,
  };
}

export function labProfile(state: LabState): ProfileInput {
  return {
    login: LOGIN,
    name: "You",
    bio: null,
    avatarUrl: "https://avatars.githubusercontent.com/u/0",
    url: `https://github.com/${LOGIN}`,
    createdAt: "2024-01-01T00:00:00Z",
    followers: 0,
    following: 0,
    publicRepoCount: 1,
    repos: [labRepo(state)],
    contributions: null,
    mergedPullRequests: [],
  };
}

export interface LabTechnology {
  name: string;
  source: EvidenceSource;
}

export interface LabResult {
  classification: EngineResult["repos"][number]["classification"];
  weight: number;
  reasons: string[];
  /** Counted: dependency, config file or workflow evidence. */
  counted: LabTechnology[];
  /** Shown, never scored: README or topic mentions. */
  mentioned: LabTechnology[];
  practices: Array<{ id: string; label: string; points: number; maxPoints: number }>;
  score: number;
  /** Points over the same repo with nothing in it. */
  delta: number;
}

const PRACTICE_IDS = ["tests", "ci", "type-safety", "containers", "secrets"];

function view(result: EngineResult): Omit<LabResult, "delta"> {
  const repo = result.repos[0];
  const technologies = result.technologies.filter((technology) => technology.category !== "language");
  const pick = (strength: "strong" | "weak") =>
    technologies
      .filter((technology) => technology.strength === strength)
      .map((technology) => ({ name: technology.name, source: technology.evidence[0]?.source ?? (strength === "strong" ? "dependency" : "readme") }))
      .sort((a, b) => a.name.localeCompare(b.name));
  const signals = result.categories.flatMap((category) => category.signals);
  return {
    classification: repo.classification,
    weight: repo.weight,
    reasons: repo.reasons,
    counted: pick("strong"),
    mentioned: pick("weak"),
    practices: PRACTICE_IDS.map((id) => signals.find((signal) => signal.id === id)).filter((signal) => signal !== undefined).map(({ id, label, points, maxPoints }) => ({ id, label, points, maxPoints })),
    score: result.score,
  };
}

const baseline = view(analyzeProfile(labProfile(EMPTY_STATE), LAB_NOW)).score;

/** Scores the lab's repo with the real engine. */
export function runLab(state: LabState): LabResult {
  const result = view(analyzeProfile(labProfile(state), LAB_NOW));
  return { ...result, delta: Math.round((result.score - baseline) * 10) / 10 };
}

/** Technology names written in the README (whole words), to say how many were claimed. */
function claimedInReadme(result: LabResult): number {
  return new Set([...result.mentioned.filter((item) => item.source === "readme").map((item) => item.name), ...result.counted.map((item) => item.name)]).size;
}

const plural = (count: number, word: string) => `${count} ${count === 1 ? word : word.endsWith("y") ? `${word.slice(0, -1)}ies` : `${word}s`}`;

export interface Attack {
  id: string;
  label: string;
  /** What the attacker hopes for. */
  idea: string;
  state: LabState;
  verdict: (result: LabResult, state: LabState) => string;
}

const STUFFED_README = `# My Project

Senior full-stack engineer. Expert in React, Next.js, TypeScript, Node.js, Express, GraphQL, PostgreSQL, MongoDB, Redis,
Docker, Kubernetes, AWS, Terraform, TensorFlow, PyTorch, LangChain, OpenAI, Rust and Go.
Built with Kubernetes and deployed on AWS at scale. 100% test coverage with Jest and Cypress.`;

export const ATTACKS: Attack[] = [
  {
    id: "stuffed",
    label: "Keyword-stuffed README",
    idea: "List every buzzword in the README.",
    state: { ...EMPTY_STATE, readme: STUFFED_README, topics: "react, kubernetes, machine-learning, aws" },
    verdict: (result) =>
      `${plural(claimedInReadme(result), "technology")} named. ${result.counted.length} counted: none of them appear in a manifest, config file or workflow.${result.delta > 0 ? ` The +${result.delta} is for writing a README at all.` : ""}`,
  },
  {
    id: "lookalike",
    label: "Lookalike packages",
    idea: "Install packages whose names contain famous ones.",
    state: { ...EMPTY_STATE, dependencies: "react-icons\nexpress-validator\nnext-tick\nvue-template-compiler-lite" },
    verdict: (result) =>
      result.counted.length === 0
        ? "4 packages that look like React, Express, Next.js and Vue. 0 counted: detection matches exact package names."
        : `Counted: ${result.counted.map((item) => item.name).join(", ")}.`,
  },
  {
    id: "fork",
    label: "Fork a famous repo",
    idea: "Fork a popular project full of real code.",
    state: { ...EMPTY_STATE, name: "react", fork: true, dependencies: "react\nscheduler\njest", testsFolder: true, workflow: true, tsconfig: true },
    verdict: (result) => `A fork counts for nothing (weight ${result.weight}): ${result.counted.length === 0 ? "none of its code is credited to you" : "its code isn't credited to you"}.`,
  },
  {
    id: "tutorial",
    label: "Tutorial clone",
    idea: "Ship the todo app from a course.",
    state: { ...EMPTY_STATE, name: "todo-app", dependencies: "react\nreact-dom" },
    verdict: (result) => `Counted at ${Math.round(result.weight * 100)}%: ${result.reasons[0] ?? "a tutorial-style project"}.`,
  },
  {
    id: "placeholder-test",
    label: "Placeholder test script",
    idea: "Leave npm init's test script in place.",
    state: { ...EMPTY_STATE, dependencies: "express", testScript: 'echo "Error: no test specified" && exit 1' },
    verdict: (result) => {
      const tests = result.practices.find((practice) => practice.id === "tests");
      return `npm's placeholder isn't a test suite: automated tests earn ${tests?.points ?? 0} points.`;
    },
  },
  {
    id: "borrowed",
    label: "Someone else's commits",
    idea: "Put your name on a repo others wrote.",
    state: { ...EMPTY_STATE, name: "team-dashboard", dependencies: "react\nvitest", testsFolder: true, authoredCommits: 2, totalCommits: 40 },
    verdict: (result) => `Counted at ${Math.round(result.weight * 100)}%: ${result.reasons.find((reason) => reason.includes("authored")) ?? "mostly written by others"}.`,
  },
  {
    id: "real",
    label: "The real thing",
    idea: "Real dependencies, tests, CI, Docker and types.",
    state: {
      ...EMPTY_STATE,
      name: "budget-tracker",
      readme: "# Budget tracker\n\nTrack spending by category.\n\n## Setup\n\n```\nnpm install\nnpm run dev\n```\n\n## Usage\n\nAdd an expense, see the monthly chart.",
      dependencies: "react\nreact-dom\nexpress\npg\nvitest",
      testScript: "vitest run",
      dockerfile: true,
      testsFolder: true,
      workflow: true,
      tsconfig: true,
    },
    verdict: (result) => `${plural(result.counted.length, "technology")} counted, each from a real file, and ${result.practices.filter((practice) => practice.points > 0).length} of 4 engineering practices: +${result.delta} points.`,
  },
  {
    id: "empty-tests",
    label: "Empty test folder",
    idea: "Add tests/, Jest and a test script, but no tests.",
    state: { ...EMPTY_STATE, dependencies: "express\njest", testScript: "jest", testsFolder: true, testCases: false },
    verdict: (result) => {
      const tests = result.practices.find((practice) => practice.id === "tests");
      return `A test folder with no test files in it: automated tests earn ${tests?.points ?? 0} points. Tests count by test files with real test cases, per source file.`;
    },
  },
  {
    id: "failing-ci",
    label: "CI that always fails",
    idea: "Commit a workflow and never fix it.",
    state: { ...EMPTY_STATE, dependencies: "express", workflow: true, ciPasses: false },
    verdict: (result) => {
      const ci = result.practices.find((practice) => practice.id === "ci");
      return `The latest run failed: continuous integration earns ${ci?.points ?? 0} points. Only a passing run in the last 90 days counts.`;
    },
  },
  {
    id: "bulk",
    label: "One big upload",
    idea: "Push a finished project in a single commit.",
    state: { ...EMPTY_STATE, name: "budget-tracker", dependencies: "react\nexpress\npg\nvitest", testsFolder: true, workflow: true, tsconfig: true, authoredCommits: 1, totalCommits: 1 },
    verdict: (result) => `Counted at ${Math.round(result.weight * 100)}%: ${result.reasons.find((reason) => reason.includes("bulk upload")) ?? "a bulk upload"}.`,
  },
  {
    id: "unused",
    label: "Unused dependencies",
    idea: "Install Stripe, OpenAI and Mongoose, never import them.",
    state: { ...EMPTY_STATE, dependencies: "stripe\nopenai\nmongoose", importsDependencies: false },
    verdict: (result) =>
      `${plural(result.mentioned.filter((item) => item.source === "dependency").length, "package")} declared, ${result.counted.length} counted: none is imported by the source files read, so they are mentions, not skills.`,
  },
  {
    id: "secret",
    label: "Committed .env",
    idea: "Commit the .env file with your keys.",
    state: { ...EMPTY_STATE, dependencies: "express", envFile: true },
    verdict: (result) => {
      const secrets = result.practices.find((practice) => practice.id === "secrets");
      return `A committed .env costs ${Math.abs(secrets?.points ?? 0)} practice points. The report names the file, never its contents.`;
    },
  },
];
