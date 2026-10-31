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
  ];
  const total = Math.max(1, Math.round(state.totalCommits));
  const authored = Math.min(total, Math.max(0, Math.round(state.authoredCommits)));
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

const PRACTICE_IDS = ["tests", "ci", "type-safety", "containers"];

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
];
