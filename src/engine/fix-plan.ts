import { looksLikeTutorialName } from "./classify";
import { pickSampleFiles } from "./evidence";
import { extractRepoFacts, type RepoFacts } from "./facts";
import { type Ecosystem, FIX_KINDS, type FixKind } from "./fix-kinds";
import { analyzeProfile, rememberingReader } from "./index";
import type { EngineResult, ProfileInput, RepoAssessment, RepoInput, RootEntry } from "./types";

/**
 * "Fix my profile": the few smallest changes that raise the score most.
 *
 * Every gain is measured, never estimated: each candidate change is applied
 * to a copy of the real profile input and the real engine runs again. The
 * file a step offers is the exact file that was simulated, so what the user
 * commits is what was scored. Pure and deterministic.
 */

export * from "./fix-kinds";

/** Rough minutes for each change, used to prefer small changes. */
export const FIX_EFFORT: Record<FixKind, number> = {
  about: 2,
  license: 2,
  ci: 10,
  types: 10,
  "test-runner": 10,
  docker: 15,
  demo: 15,
  readme: 20,
  tests: 30,
};

export const MAX_FIX_STEPS = 5;
/** Smallest measured gain worth a step, in points before category rounding. */
export const MIN_FIX_GAIN = 0.5;
/** A repo with no push for this long is left alone: polishing a finished project isn't useful advice. */
export const DORMANT_DAYS = 365;
/** Repos considered, best first; each one costs up to one engine run per fix kind per round. */
export const MAX_FIX_REPOS = 8;

export interface FixFile {
  path: string;
  content: string;
  /** "create" a new file, "append" to an existing one, or "replace" it (a boilerplate README). */
  mode: "create" | "append" | "replace";
}

export interface FixSignalDelta {
  id: string;
  label: string;
  delta: number;
}

export interface FixStep {
  repo: string;
  url: string;
  branch: string | null;
  kind: FixKind;
  ecosystem: Ecosystem;
  effortMinutes: number;
  /** Points this step earns before categories are rounded to whole numbers, given the steps before it. */
  gain: number;
  /** The displayed (rounded) score after this step. */
  scoreAfter: number;
  signals: FixSignalDelta[];
  /** The file to commit; null for repo settings (license picker, About, homepage). */
  file: FixFile | null;
}

export interface FixPlan {
  /** Displayed scores: every category is rounded, so they can move by more or less than `points`. */
  before: number;
  after: number;
  /** What all the steps earn together before that rounding. */
  points: number;
  steps: FixStep[];
}

const FRONTEND_TECH = new Set(["React", "Next.js", "Vue", "Nuxt", "Angular", "Svelte", "Streamlit"]);

export function ecosystemOf(repo: RepoInput): Ecosystem {
  const files = repo.files ?? {};
  const root = new Set((repo.rootEntries ?? []).map((entry) => entry.name));
  if (files.packageJson) return "node";
  if (files.requirementsTxt || files.pyprojectToml) return "python";
  if (root.has("go.mod")) return "go";
  if (root.has("Cargo.toml")) return "rust";
  if (root.has("pom.xml")) return "maven";
  if (root.has("build.gradle") || root.has("build.gradle.kts")) return "gradle";
  if (root.has("CMakeLists.txt")) return "cmake";
  if (root.has("Makefile")) return "make";
  switch (repo.primaryLanguage) {
    case "JavaScript":
    case "TypeScript":
      return "node";
    case "Python":
    case "Jupyter Notebook":
      return "python";
    case "Go":
      return "go";
    case "Rust":
      return "rust";
    default:
      return "other";
  }
}

// ---------------------------------------------------------------- templates

function ciWorkflow(ecosystem: Ecosystem, repo: RepoInput): string | null {
  const head = "name: CI\non:\n  push:\n  pull_request:\njobs:\n  build:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n";
  switch (ecosystem) {
    case "node":
      return `${head}      - uses: actions/setup-node@v4\n        with:\n          node-version: 22\n      - run: npm ci\n      - run: npm test\n`;
    case "python": {
      const install = repo.files?.requirementsTxt ? "pip install -r requirements.txt pytest" : "pip install . pytest";
      return `${head}      - uses: actions/setup-python@v5\n        with:\n          python-version: "3.12"\n      - run: ${install}\n      - run: pytest\n`;
    }
    case "go":
      return `${head}      - uses: actions/setup-go@v5\n        with:\n          go-version: stable\n      - run: go build ./...\n      - run: go test ./...\n`;
    case "rust":
      return `${head}      - run: cargo build --verbose\n      - run: cargo test --verbose\n`;
    case "maven":
      return `${head}      - uses: actions/setup-java@v4\n        with:\n          distribution: temurin\n          java-version: "21"\n      - run: mvn -B verify\n`;
    case "gradle":
      return `${head}      - uses: actions/setup-java@v4\n        with:\n          distribution: temurin\n          java-version: "21"\n      - run: ./gradlew test\n`;
    case "cmake":
      return `${head}      - run: cmake -B build\n      - run: cmake --build build\n      - run: ctest --test-dir build --output-on-failure\n`;
    case "make":
      return `${head}      - run: make\n      - run: make test\n`;
    default:
      return null;
  }
}

/** A real source file the starter test can load: the first one `pickSampleFiles` would read, in the ecosystem's language. */
function subjectFile(repo: RepoInput, extensions: RegExp): string | null {
  return pickSampleFiles(repo.tree ?? []).sources.find((path) => extensions.test(path)) ?? null;
}

function testFile(ecosystem: Ecosystem, repo: RepoInput): { path: string; content: string } | null {
  switch (ecosystem) {
    case "node": {
      const typescript = (repo.languages.TypeScript ?? 0) > 0;
      // A test must exercise project code to count (literal-only assertions don't), so it loads a real module.
      const subject = subjectFile(repo, /\.(?:[cm]?[jt]sx?)$/);
      const importLine = subject ? `import * as subject from "../${subject.replace(/\.[cm]?[jt]sx?$/, "")}";` : `// import * as subject from "../src/your-module";`;
      const assertion = subject ? "expect(subject).toBeDefined();" : "// expect(yourFunction(input)).toEqual(expected);";
      return {
        path: `tests/smoke.test.${typescript ? "ts" : "js"}`,
        content: `import { describe, expect, it } from "vitest";\n${importLine}\n\n// A starting point: replace it with a test of one real function from ${repo.name}.\ndescribe("${repo.name}", () => {\n  it("loads", () => {\n    ${assertion}\n  });\n});\n`,
      };
    }
    case "python": {
      const subject = subjectFile(repo, /\.py$/);
      const moduleName = subject ? subject.replace(/\.py$/, "").replace(/\/(?:__init__)?$/, "").replace(/\//g, ".") : null;
      return {
        path: "tests/test_smoke.py",
        content: moduleName
          ? `# A starting point: replace it with a test of one real function from ${repo.name}.\nimport ${moduleName} as subject\n\n\ndef test_loads():\n    assert subject is not None\n`
          : `# Replace this with a test of one real function from ${repo.name}:\n# from your_module import your_function\n\n\ndef test_does_the_thing_it_promises():\n    # assert your_function(input) == expected\n    pass\n`,
      };
    }
    case "rust":
      return {
        path: "tests/smoke.rs",
        content: `// Replace this with a test of one public function from ${repo.name}.\n\n#[test]\nfn does_the_thing_it_promises() {\n    assert_eq!(1 + 1, 2);\n}\n`,
      };
    case "cmake":
    case "make":
      return {
        path: "tests/test_main.cpp",
        content: `// Replace this with a test of one real function from ${repo.name}.\n#include <cassert>\n\nint main() {\n    assert(1 + 1 == 2);\n    return 0;\n}\n`,
      };
    default:
      return null;
  }
}

function testRunnerFile(ecosystem: Ecosystem, repo: RepoInput): { path: string; content: string } | null {
  if (ecosystem === "node" && repo.files?.packageJson) {
    return {
      path: "vitest.config.js",
      content: `// Then run: npm install --save-dev vitest\n// and add "test": "vitest run" to the scripts in package.json.\nimport { defineConfig } from "vitest/config";\n\nexport default defineConfig({\n  test: { include: ["tests/**/*.test.{js,ts}"] },\n});\n`,
    };
  }
  if (ecosystem === "python") {
    return { path: "pytest.ini", content: "[pytest]\ntestpaths = tests\naddopts = -q\n" };
  }
  return null;
}

function typesFile(ecosystem: Ecosystem): { path: string; content: string } | null {
  if (ecosystem === "node") {
    return {
      path: "tsconfig.json",
      content: `{\n  "compilerOptions": {\n    "allowJs": true,\n    "checkJs": true,\n    "noEmit": true,\n    "strict": true,\n    "module": "esnext",\n    "moduleResolution": "bundler",\n    "target": "es2022",\n    "skipLibCheck": true\n  },\n  "exclude": ["node_modules", "dist", "build"]\n}\n`,
    };
  }
  if (ecosystem === "python") {
    return { path: "mypy.ini", content: "[mypy]\npython_version = 3.12\nignore_missing_imports = True\ncheck_untyped_defs = True\n" };
  }
  return null;
}

function dockerfile(ecosystem: Ecosystem, repo: RepoInput): string | null {
  switch (ecosystem) {
    case "node":
      return `FROM node:22-alpine\nWORKDIR /app\nCOPY package*.json ./\nRUN npm ci\nCOPY . .\nRUN npm run build --if-present\nEXPOSE 3000\nCMD ["npm", "start"]\n`;
    case "python": {
      const install = repo.files?.requirementsTxt ? "COPY requirements.txt .\nRUN pip install --no-cache-dir -r requirements.txt\nCOPY . ." : "COPY . .\nRUN pip install --no-cache-dir .";
      return `FROM python:3.12-slim\nWORKDIR /app\n${install}\n# Replace with the command that starts ${repo.name}.\nCMD ["python", "main.py"]\n`;
    }
    case "go":
      return `FROM golang:1.23 AS build\nWORKDIR /src\nCOPY . .\nRUN CGO_ENABLED=0 go build -o /app .\n\nFROM gcr.io/distroless/static\nCOPY --from=build /app /app\nENTRYPOINT ["/app"]\n`;
    case "rust":
      return `FROM rust:1 AS build\nWORKDIR /src\nCOPY . .\nRUN cargo build --release\n\nFROM debian:stable-slim\nCOPY --from=build /src/target/release/${repo.name} /usr/local/bin/app\nCMD ["app"]\n`;
    default:
      return null;
  }
}

function setupCommands(ecosystem: Ecosystem): string {
  switch (ecosystem) {
    case "node":
      return "npm install\nnpm run dev";
    case "python":
      return "pip install -r requirements.txt\npython main.py";
    case "go":
      return "go run .";
    case "rust":
      return "cargo run";
    case "maven":
      return "mvn package";
    case "gradle":
      return "./gradlew run";
    case "cmake":
      return "cmake -B build && cmake --build build";
    case "make":
      return "make";
    default:
      return "# the commands that build and run it";
  }
}

/** README sections that make the engine count the README as substantive and structured. */
export function readmeSections(repo: RepoInput, ecosystem: Ecosystem, withTitle: boolean): string {
  const title = withTitle ? `# ${repo.name}\n\n` : "";
  return `${title}## What it does\n\nDescribe in two or three sentences the problem ${repo.name} solves, who it is for, and what happens when someone uses it. Mention the one design decision you are proudest of and why you made it.\n\n## Getting started\n\n\`\`\`bash\n${setupCommands(ecosystem)}\n\`\`\`\n\n## How it works\n\nWalk through the main pieces: where a request or input enters, which module handles it, and where the result goes. Point to the files a reader should open first.\n\n## What I would do next\n\nList the next improvement you would make and the trade-off it fixes.\n`;
}

// ---------------------------------------------------------------- patches

interface Patch {
  repo: RepoInput;
  file: FixFile | null;
}

function withRootEntry(repo: RepoInput, entry: RootEntry): RootEntry[] {
  const entries = repo.rootEntries ?? [];
  return entries.some((item) => item.name === entry.name) ? entries : [...entries, entry];
}

/** The repo with one more file: in the root listing, and in the tree and the files read when those were fetched. */
function addFile(repo: RepoInput, path: string, content: string): Patch {
  const [top, ...rest] = path.split("/");
  const tree = repo.tree ? [...repo.tree.filter((file) => file.path !== path), { path, size: content.length }] : repo.tree;
  const samples = repo.tree ? { ...(repo.samples ?? {}), [path]: content } : repo.samples;
  return {
    repo: { ...repo, rootTreeOid: null, rootEntries: withRootEntry(repo, { name: top, type: rest.length > 0 ? "tree" : "blob" }), tree, samples },
    file: { path, content, mode: "create" },
  };
}

function isDeepReadme(facts: RepoFacts): boolean {
  const readme = facts.readme;
  return Boolean(
    readme && readme.contentLength >= 300 && !readme.isBoilerplate && readme.headingCount >= 3 && (readme.hasSetupSection || readme.hasCodeBlock),
  );
}

/**
 * The patched repo and the file to commit, or null when this fix doesn't apply to this repo.
 * A workflow is simulated as passing at `now`, a homepage as answering: the step says so.
 */
export function applyFix(kind: FixKind, repo: RepoInput, facts: RepoFacts = extractRepoFacts(repo), now: Date = new Date(repo.pushedAt ?? repo.createdAt)): Patch | null {
  const ecosystem = ecosystemOf(repo);
  switch (kind) {
    case "tests": {
      // A repo whose tests already count needs no starter file; one with a test folder but no real tests does.
      if (facts.testProof.value > 0 || (!facts.testProof.known && facts.tests.length > 0)) return null;
      const file = testFile(ecosystem, repo);
      return file && !repo.tree?.some((item) => item.path === file.path) ? addFile(repo, file.path, file.content) : null;
    }
    case "test-runner": {
      if ([...facts.strongTech.keys()].some((name) => name === "Vitest" || name === "pytest" || name === "Jest")) return null;
      const file = testRunnerFile(ecosystem, repo);
      return file ? addFile(repo, file.path, file.content) : null;
    }
    case "ci": {
      if (facts.ci.length > 0) return null;
      const content = ciWorkflow(ecosystem, repo);
      if (!content) return null;
      const patched = addFile(repo, ".github/workflows/ci.yml", content);
      const passing = {
        at: now.toISOString(),
        message: "Add CI",
        author: null,
        ci: "success" as const,
        passingWorkflows: [".github/workflows/ci.yml"],
      };
      return {
        repo: {
          ...patched.repo,
          head: null,
          files: { ...repo.files, workflows: { ...(repo.files?.workflows ?? {}), "ci.yml": content } },
          recentCommits: repo.recentCommits ? [passing, ...repo.recentCommits] : repo.recentCommits,
        },
        file: patched.file,
      };
    }
    case "types": {
      if (facts.typeSafety.length > 0) return null;
      const file = typesFile(ecosystem);
      return file ? addFile(repo, file.path, file.content) : null;
    }
    case "docker": {
      if (facts.containers.length > 0) return null;
      const content = dockerfile(ecosystem, repo);
      return content ? addFile(repo, "Dockerfile", content) : null;
    }
    case "license":
      return repo.license === null ? { repo: { ...repo, license: "MIT" }, file: null } : null;
    case "readme": {
      if (isDeepReadme(facts)) return null;
      const existing = repo.files?.readme;
      const replace = !existing || facts.readme?.isBoilerplate === true;
      const sections = readmeSections(repo, ecosystem, replace);
      const text = replace ? sections : `${(existing ?? "").trimEnd()}\n\n${sections}`;
      const patched = existing ? { ...repo } : { ...repo, rootEntries: withRootEntry(repo, { name: "README.md", type: "blob" }) };
      return {
        repo: { ...patched, files: { ...repo.files, readme: text } },
        file: { path: "README.md", content: sections, mode: !existing ? "create" : replace ? "replace" : "append" },
      };
    }
    case "demo": {
      const linked = /^https?:\/\/\S+\.\S+/.test(repo.homepageUrl ?? "");
      // A linked demo that answers needs nothing; a dead one is worth redeploying.
      if (linked && repo.homepageCheck?.ok !== false) return null;
      if (![...facts.strongTech.keys()].some((name) => FRONTEND_TECH.has(name))) return null;
      return {
        repo: { ...repo, homepageUrl: linked ? repo.homepageUrl : `https://${repo.name.toLowerCase()}.example.app`, homepageCheck: { ok: true, status: 200, reason: "HTTP 200 (once deployed)" } },
        file: null,
      };
    }
    case "about": {
      if ((repo.description?.trim().length ?? 0) >= 15 && repo.topics.length > 0) return null;
      const description = (repo.description?.trim().length ?? 0) >= 15 ? repo.description : `${repo.name}: what it does in one line`;
      const topics = repo.topics.length > 0 ? repo.topics : ["project"];
      return { repo: { ...repo, description, topics }, file: null };
    }
  }
}

// ---------------------------------------------------------------- planner

function signalPoints(result: EngineResult): Map<string, { label: string; points: number }> {
  return new Map(result.categories.flatMap((category) => category.signals.map((signal) => [signal.id, { label: signal.label, points: signal.points }] as const)));
}

function signalDeltas(before: EngineResult, after: EngineResult): FixSignalDelta[] {
  const old = signalPoints(before);
  return [...signalPoints(after)]
    .map(([id, { label, points }]) => ({ id, label, delta: Math.round((points - (old.get(id)?.points ?? 0)) * 10) / 10 }))
    .filter((item) => item.delta !== 0)
    .sort((a, b) => b.delta - a.delta || a.id.localeCompare(b.id));
}

const round1 = (value: number) => Math.round(value * 10) / 10;

/** The score before each category is rounded to a whole number. Signals carry one decimal, so this does too. */
export function unroundedScore(result: EngineResult): number {
  return round1(
    result.categories.reduce((total, category) => {
      const points = category.signals.reduce((sum, signal) => sum + signal.points, 0);
      return total + Math.max(0, Math.min(category.max, points));
    }, 0),
  );
}

function isDormant(repo: RepoInput, now: Date): boolean {
  return now.getTime() - Date.parse(repo.pushedAt ?? repo.createdAt) > DORMANT_DAYS * 24 * 60 * 60 * 1_000;
}

/** Repos a fix may target: inspected originals still being worked on that are mostly the user's, or held back only by a boilerplate README. */
export function fixCandidates(profile: ProfileInput, engine: EngineResult, now: Date): string[] {
  const assessments = new Map<string, RepoAssessment>(engine.repos.map((item) => [item.name, item]));
  const rank = new Map(engine.topRepos.map((name, index) => [name, index]));
  return profile.repos
    .filter((repo) => {
      const assessment = assessments.get(repo.name);
      if (!assessment || repo.files === null || repo.isFork || repo.isArchived || repo.isEmpty || isDormant(repo, now)) return false;
      if (repo.name.toLowerCase() === profile.login.toLowerCase()) return false;
      if (assessment.classification === "original") return assessment.weight >= 0.5;
      return assessment.classification === "tutorial" && !looksLikeTutorialName(repo.name) && repo.files.readme !== undefined;
    })
    .sort(
      (a, b) =>
        (assessments.get(b.name)?.weight ?? 0) - (assessments.get(a.name)?.weight ?? 0) ||
        (rank.get(a.name) ?? Infinity) - (rank.get(b.name) ?? Infinity) ||
        a.name.localeCompare(b.name),
    )
    .slice(0, MAX_FIX_REPOS)
    .map((repo) => repo.name);
}

/**
 * Greedy: each round tries every (repo, fix) pair on the current profile,
 * keeps the one with the best real gain per √minute, applies it, and goes
 * again. Changes interact (saturation), so each gain is measured after the
 * steps before it, and before category rounding: a 1.4-point change can move
 * the displayed score by 3, and calling that "+3" would oversell it.
 *
 * Every trial is a full engine run, but only the patched repo is read again:
 * the others keep the facts of the run before.
 */
export function fixPlan(profile: ProfileInput, now: Date, baseline: EngineResult = analyzeProfile(profile, now)): FixPlan {
  const candidates = fixCandidates(profile, baseline, now);
  let current = profile;
  let currentResult = baseline;
  const reader = rememberingReader();
  const patches = new Map<string, { repo: RepoInput; patch: ReturnType<typeof applyFix> }>();
  const steps: FixStep[] = [];
  const used = new Set<string>();

  while (steps.length < MAX_FIX_STEPS) {
    let best: { step: FixStep; profile: ProfileInput; result: EngineResult; value: number } | null = null;
    for (const name of candidates) {
      const repo = current.repos.find((item) => item.name === name);
      if (!repo) continue;
      const facts = reader.facts(repo);
      for (const kind of FIX_KINDS) {
        const key = `${name}:${kind}`;
        if (used.has(key)) continue;
        // A repo no step has touched since the last round gets the same patch again.
        let known = patches.get(key);
        if (known?.repo !== repo) patches.set(key, (known = { repo, patch: applyFix(kind, repo, facts, now) }));
        const { patch } = known;
        if (!patch) continue;
        const nextProfile = { ...current, repos: current.repos.map((item) => (item.name === name ? patch.repo : item)) };
        const result = analyzeProfile(nextProfile, now, reader);
        const gain = round1(unroundedScore(result) - unroundedScore(currentResult));
        if (gain < MIN_FIX_GAIN) continue;
        const effort = FIX_EFFORT[kind];
        // Gain per √minute: small changes win ties, but a big gain is worth a little more time.
        const value = gain / Math.sqrt(effort);
        if (!best || value > best.value || (value === best.value && gain > best.step.gain)) {
          best = {
            value,
            profile: nextProfile,
            result,
            step: {
              repo: name,
              url: repo.url,
              branch: repo.defaultBranch ?? null,
              kind,
              ecosystem: ecosystemOf(repo),
              effortMinutes: effort,
              gain,
              scoreAfter: result.score,
              signals: signalDeltas(currentResult, result),
              file: patch.file,
            },
          };
        }
      }
    }
    if (!best) break;
    steps.push(best.step);
    used.add(`${best.step.repo}:${best.step.kind}`);
    current = best.profile;
    currentResult = best.result;
  }

  return { before: baseline.score, after: currentResult.score, points: round1(unroundedScore(currentResult) - unroundedScore(baseline)), steps };
}
