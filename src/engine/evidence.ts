import type { TechRule } from "./rules";
import type { RepoInput, TreeFile } from "./types";

/**
 * Proof that goes beyond file names: which files are tests and which are
 * source, which files to read, whether those tests contain real test cases,
 * whether a declared dependency is imported, and what the latest CI run
 * concluded. Pure: the GitHub fetcher calls `pickSampleFiles` to decide what
 * to read, and the engine reads the same rules back, so both agree.
 */

const CODE_EXTENSIONS = new Set([
  "js", "jsx", "ts", "tsx", "mjs", "cjs", "vue", "svelte", "py", "go", "rs", "java", "kt", "rb", "php", "cs", "cpp", "cc", "c", "h", "hpp", "swift", "dart", "scala",
]);
/** Generated or vendored folders: never source, never tests. */
const SKIPPED_DIRS = new Set(["node_modules", ".git", "dist", "build", ".next", "out", "vendor", "venv", ".venv", "env", "__pycache__", "coverage", "target", "bin", "obj", ".turbo", ".cache", "public", "static", "__generated__", "migrations"]);
const TEST_DIRS = new Set(["test", "tests", "__tests__", "spec", "specs", "e2e", "cypress", "playwright", "testing"]);
const TEST_NAME = /(?:\.(?:test|spec)\.[cm]?[jt]sx?$|^test_[^/]*\.py$|_test\.(?:py|go)$|Tests?\.(?:java|kt|cs)$|_spec\.rb$)/;

/** Fewer real test files than this earns nothing: one sample test is not a test suite. */
export const MIN_TEST_FILES = 2;
/** Test files per source file for full credit: one test file for every four source files. */
export const FULL_TEST_RATIO = 0.25;
/** A dependency is only checked when at least this many source files were read. */
export const MIN_SOURCE_SAMPLES = 3;
/** A CI run older than this no longer counts. */
export const CI_FRESH_DAYS = 90;

export const SAMPLE_LIMITS = { tests: 3, sources: 8, maxBytes: 40_000, minBytes: 80 } as const;

function extension(path: string): string {
  const name = path.split("/").pop() ?? "";
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

function inSkippedDir(path: string): boolean {
  return path.split("/").slice(0, -1).some((part) => SKIPPED_DIRS.has(part.toLowerCase()));
}

export function isCodePath(path: string): boolean {
  if (!CODE_EXTENSIONS.has(extension(path)) || inSkippedDir(path)) return false;
  const name = path.split("/").pop() ?? "";
  // Type declarations and tool configs are not code someone wrote to be tested.
  return !/\.(?:d\.ts|generated\.[cm]?[jt]sx?)$/.test(name) && !/(?:^|\.)config\.[cm]?[jt]s$/.test(name) && !name.startsWith(".");
}

export function isTestPath(path: string): boolean {
  if (!isCodePath(path)) return false;
  const name = path.split("/").pop() ?? "";
  return TEST_NAME.test(name) || path.split("/").slice(0, -1).some((part) => TEST_DIRS.has(part.toLowerCase()));
}

export function isSourcePath(path: string): boolean {
  return isCodePath(path) && !isTestPath(path);
}

/** Calls that define a test case, in the languages DevPulse reads. */
const TEST_CASE = /\b(?:it|test|describe)(?:\.each\([^)]*\))?\s*\(\s*["'`]|^\s*(?:async\s+)?def\s+test_\w+|\bassert(?:Equal|True|_eq|That)?\b|@Test\b|#\[test\]|\bfunc\s+Test\w+\s*\(/m;

/** An expression made only of literals and operators: it can't exercise project code. */
export function isLiteralExpression(expression: string): boolean {
  const stripped = expression
    .replace(/(["'`])(?:\\.|(?!\1).)*\1/g, "0")
    .replace(/\b(?:true|false|null|undefined|None|True|False|and|or|not|is|in)\b/g, "0")
    .trim();
  return stripped.length > 0 && /^[\d\s+\-*/%().,<>=!&|[\]{}]+$/.test(stripped);
}

/** The argument of each `expect(…)`, allowing one level of nested parentheses. */
function expectArguments(text: string): string[] {
  return [...text.matchAll(/\bexpect\s*\(((?:[^()]|\([^()]*\))*)\)/g)].map((match) => match[1]);
}

/** The expression of each Python `assert`, without its message. */
function pythonAsserts(text: string): string[] {
  return [...text.matchAll(/^\s*assert\s+(.+?)\s*(?:,\s*["'].*)?$/gm)].map((match) => match[1]);
}

/**
 * True when a test file defines test cases that can exercise project code.
 * Assertions made only of literals (`expect(1 + 1).toBe(2)`, `assert 1 + 1 == 2`)
 * are not tests of anything; a file whose every JS `expect` and Python `assert`
 * is literal doesn't count. Other languages keep the test-case check alone.
 */
export function hasTestCases(text: string): boolean {
  if (!TEST_CASE.test(text)) return false;
  const assertions = [...expectArguments(text), ...pythonAsserts(text)];
  return assertions.length === 0 || assertions.some((expression) => !isLiteralExpression(expression));
}

/** Source files whose names hint at wiring (entry points, data, auth, APIs) are read first: that's where imports live. */
const WIRING_HINT = /(?:^|[/_.-])(?:index|main|app|server|api|routes?|db|database|prisma|client|auth|store|models?|schema|service|handler|page|layout|lib)(?:[/_.-]|$)/i;

function depth(path: string): number {
  return path.split("/").length;
}

/**
 * Which files to read for a repo, chosen from its tree: a few test files from
 * different folders and the source files most likely to import its
 * dependencies. Deterministic.
 */
export function pickSampleFiles(tree: TreeFile[]): { tests: string[]; sources: string[] } {
  const sized = tree.filter((file) => file.size === null || (file.size >= SAMPLE_LIMITS.minBytes && file.size <= SAMPLE_LIMITS.maxBytes));
  // Files named like tests first (a helper in tests/ proves nothing), one per folder, then fill up.
  const candidates = sized
    .filter((item) => isTestPath(item.path))
    .map((item) => ({ path: item.path, named: TEST_NAME.test(item.path.split("/").pop() ?? "") }))
    .sort((a, b) => Number(b.named) - Number(a.named) || a.path.localeCompare(b.path));
  const tests: string[] = [];
  const seenDirs = new Set<string>();
  for (const pass of [true, false]) {
    for (const file of candidates) {
      if (tests.length >= SAMPLE_LIMITS.tests) break;
      const dir = file.path.split("/").slice(0, -1).join("/");
      if (tests.includes(file.path) || (pass && seenDirs.has(dir))) continue;
      seenDirs.add(dir);
      tests.push(file.path);
    }
  }
  const sources = sized
    .filter((item) => isSourcePath(item.path))
    .map((item) => ({ path: item.path, rank: (WIRING_HINT.test(item.path) ? 0 : 10) + depth(item.path) }))
    .sort((a, b) => a.rank - b.rank || a.path.localeCompare(b.path))
    .slice(0, SAMPLE_LIMITS.sources)
    .map((item) => item.path);
  return { tests, sources };
}

export interface TestProof {
  /** False when the tree wasn't read: the old name-based detection is used at half credit. */
  known: boolean;
  testFiles: number;
  sourceFiles: number;
  /** Sampled test files that contain test cases, and how many test files were read. */
  realSamples: string[];
  sampled: number;
  /** 0–1: this repo's contribution to the tests signal. */
  value: number;
  note: string;
}

export function testProof(repo: RepoInput, nameBased: string[]): TestProof {
  if (!repo.tree) {
    const value = nameBased.length > 0 ? 0.5 : 0;
    return { known: false, testFiles: 0, sourceFiles: 0, realSamples: [], sampled: 0, value, note: value > 0 ? `${nameBased.join(", ")} (file tree not read, counted at half)` : "" };
  }
  const testFiles = repo.tree.filter((file) => isTestPath(file.path)).map((file) => file.path);
  const sourceFiles = repo.tree.filter((file) => isSourcePath(file.path)).length;
  const sampledTests = Object.keys(repo.samples ?? {}).filter((path) => isTestPath(path));
  const realSamples = sampledTests.filter((path) => hasTestCases(repo.samples?.[path] ?? "")).sort();
  const ratio = testFiles.length / Math.max(1, sourceFiles);
  const base = { known: true, testFiles: testFiles.length, sourceFiles, realSamples, sampled: sampledTests.length };

  if (testFiles.length === 0) return { ...base, value: 0, note: nameBased.length > 0 ? "test folder or runner, but no test files" : "" };
  if (sampledTests.length > 0 && realSamples.length === 0) {
    return { ...base, value: 0, note: `${testFiles.length} test file(s), none of the ${sampledTests.length} read contain a test case` };
  }
  if (testFiles.length < MIN_TEST_FILES) return { ...base, value: 0, note: "a single test file" };
  // Tree read but test files couldn't be: count them, at half.
  const verified = sampledTests.length > 0 ? 1 : 0.5;
  const value = Math.min(1, ratio / FULL_TEST_RATIO) * verified;
  const read = sampledTests.length > 0 ? `${realSamples.length} of ${sampledTests.length} read have test cases` : "test files not read, counted at half";
  return { ...base, value, note: `${testFiles.length} test files for ${sourceFiles} source files (${read})` };
}

export type CiState = "passing" | "failing" | "stale" | "never-ran" | "unknown" | "tests-unverified";

export interface CiProof {
  state: CiState;
  /** Date of the commit whose run decided the state. */
  at: string | null;
  /** 0–1: this repo's contribution to the CI signal. */
  value: number;
  note: string;
}

const DAY_MS = 86_400_000;
const WORKFLOW_PATH_PREFIX = ".github/workflows/";
const TEST_COMMAND = /^(?:(?:npm|pnpm|yarn|bun) (?:run )?test|(?:npx |uv run )?(?:vitest|jest|pytest)|python3? -m (?:pytest|unittest)|(?:go|cargo|dotnet|make) test|mvn (?:-\S+ )*(?:test|verify)|(?:\.\/gradlew|gradle) test|ctest)(?:\s|$)/;
const INLINE_COMMAND = /^\s*(?:-\s*)?run:[ \t]*(\S[^\r\n]*)/gm;
const INLINE_NAME = /^\s*(?:-\s*)?name:[ \t]*(\S[^\r\n]*)/gm;
const unquote = (value: string) => value.trim().replace(/^(["'])(.*)\1$/, "$2");

function testCommands(definition: string): string[] {
  return [...definition.matchAll(INLINE_COMMAND)]
    .map(([, raw]) => unquote(raw))
    .filter((command) => TEST_COMMAND.test(command) && !/[;|&<>]/.test(command));
}

function passedTestWorkflow(repo: RepoInput, workflows: string[], passingSteps: Record<string, string[]>): string | undefined {
  return workflows.find((name) => {
    const steps = passingSteps[WORKFLOW_PATH_PREFIX + name] ?? [];
    const definition = repo.files?.workflows?.[name] ?? "";
    const named = new Set([...definition.matchAll(INLINE_NAME)].map(([, raw]) => unquote(raw)));
    return testCommands(definition).some((command) => {
      const defaultName = `Run ${command}`;
      return !named.has(defaultName) && steps.includes(defaultName);
    });
  });
}

/** Workflow files that run a recognized test command: the only ones whose result matters here. */
export function testWorkflowPaths(workflows: Record<string, string>): string[] {
  return Object.entries(workflows).flatMap(([name, definition]) => (testCommands(definition).length > 0 ? [WORKFLOW_PATH_PREFIX + name] : []));
}

/**
 * The newest commit's tests may still be running, which says nothing about them yet:
 * the same workflow's last finished run is the latest result there is.
 */
function pendingProof(repo: RepoInput, workflows: string[], now: Date): CiProof | null {
  for (const run of repo.head?.pendingRuns ?? []) {
    if (Math.floor((now.getTime() - Date.parse(run.committedAt)) / DAY_MS) > CI_FRESH_DAYS) continue;
    const workflow = passedTestWorkflow(repo, workflows, { [run.path]: run.passingSteps });
    if (workflow) return { state: "passing", at: run.committedAt, value: 1, note: `Test step passed on the last finished run (${workflow}); the newest commit's run hasn't finished` };
  }
  return null;
}

/** The latest GitHub Actions result on the default branch, judged at `now`. */
export function ciProof(repo: RepoInput, workflows: string[], now: Date): CiProof {
  if (workflows.length === 0) return { state: "never-ran", at: null, value: 0, note: "" };
  if (repo.head) {
    const { committedAt: at, passingSteps } = repo.head;
    const days = Math.floor((now.getTime() - Date.parse(at)) / DAY_MS);
    if (days > CI_FRESH_DAYS) return { state: "stale", at, value: 0, note: `Inspected revision is over ${CI_FRESH_DAYS} days old` };
    if (!passingSteps) return { state: "unknown", at, value: 0, note: "Could not check test steps on the inspected revision" };
    const workflow = passedTestWorkflow(repo, workflows, passingSteps);
    if (!workflow) {
      return pendingProof(repo, workflows, now) ?? { state: "tests-unverified", at, value: 0, note: "No successful recognized test step on the inspected revision" };
    }
    return { state: "passing", at, value: 1, note: `Test step passed on the inspected revision (${workflow})` };
  }
  if (!repo.recentCommits) return { state: "unknown", at: null, value: 0.5, note: `Workflows: ${workflows.join(", ")} (run status unknown, counted at half)` };
  const latest = repo.recentCommits.find((commit) => commit.ci === "success" || commit.ci === "failure");
  if (!latest) return { state: "never-ran", at: null, value: 0, note: `Workflows: ${workflows.join(", ")}, but no run on the latest ${repo.recentCommits.length} commits` };
  const days = Math.floor((now.getTime() - Date.parse(latest.at)) / DAY_MS);
  if (latest.ci === "failure") return { state: "failing", at: latest.at, value: 0, note: `Latest run failed (${days} day(s) ago)` };
  if (days > CI_FRESH_DAYS) return { state: "stale", at: latest.at, value: 0, note: `Last passing run ${days} days ago (over ${CI_FRESH_DAYS})` };
  const passingWorkflows = latest.passingWorkflows;
  if (passingWorkflows) {
    const testWorkflow = workflows.find((name) => passingWorkflows.includes(WORKFLOW_PATH_PREFIX + name) &&
      testCommands(repo.files?.workflows?.[name] ?? "").length > 0);
    if (!testWorkflow) {
      return { state: "tests-unverified", at: latest.at, value: 0, note: "No recent passing workflow matched a sampled workflow with a recognized test command" };
    }
    return { state: "passing", at: latest.at, value: 1, note: `Latest passing run for a workflow with a test command (${testWorkflow}, ${days} day(s) ago)` };
  }
  return { state: "passing", at: latest.at, value: 1, note: `Latest run passed ${days} day(s) ago (${workflows.join(", ")})` };
}

// ---------------------------------------------------------------- imports

/** PyPI names whose import name differs. */
export const PYTHON_MODULES: Record<string, string> = {
  "psycopg2-binary": "psycopg2",
  pyjwt: "jwt",
  "python-jose": "jose",
  "python-socketio": "socketio",
  "django-allauth": "allauth",
  "kafka-python": "kafka",
  "strawberry-graphql": "strawberry",
  "scikit-learn": "sklearn",
  mysqlclient: "MySQLdb",
  "google-generativeai": "google.generativeai",
  "google-genai": "google.genai",
  "google-cloud-storage": "google.cloud",
  "google-cloud-bigquery": "google.cloud",
  "firebase-admin": "firebase_admin",
  "huggingface-hub": "huggingface_hub",
  "sentence-transformers": "sentence_transformers",
  "pytorch-lightning": "pytorch_lightning",
  "langchain-core": "langchain_core",
  "langchain-community": "langchain_community",
};

/** Proof without an import statement: files only this technology uses. */
const IMPLICIT_PROOF: Record<string, RegExp> = {
  React: /\.(?:jsx|tsx)$/,
  Vue: /\.vue$/,
  Svelte: /\.svelte$/,
  Prisma: /(?:^|\/)schema\.prisma$/,
  Django: /(?:^|\/)manage\.py$/,
};

/** Rules checked for an import: libraries code calls. Build tools, styling, test runners and DevOps are used from config or the CLI. */
export function needsImport(rule: TechRule): boolean {
  return (rule.category === "frontend" || rule.category === "backend" || rule.category === "database" || rule.category === "ai") && rule.name !== "Tailwind CSS";
}

function escape(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function npmImported(name: string, code: string): boolean {
  const specifier = name.endsWith("/*") ? `${escape(name.slice(0, -1))}[^'"]*` : `${escape(name)}(?:/[^'"]*)?`;
  return new RegExp(`(?:\\bfrom\\s*|\\brequire\\s*\\(\\s*|\\bimport\\s*\\(\\s*|\\bimport\\s+)["']${specifier}["']`).test(code);
}

function pythonImported(name: string, code: string): boolean {
  const moduleName = PYTHON_MODULES[name] ?? name.replace(/-/g, "_");
  return new RegExp(`^\\s*(?:from|import)\\s+${escape(moduleName)}\\b`, "m").test(code);
}

export interface ImportCheck {
  /** False when too few source files were read to judge. */
  checked: boolean;
  imported: boolean;
  /** The file that proves it, or the reason it doesn't count. */
  detail: string;
}

/** Whether a repo's declared dependencies for `rule` are used in the source files that were read. */
export function importCheck(rule: TechRule, declared: { npm: string[]; python: string[] }, repo: RepoInput): ImportCheck {
  const implicit = IMPLICIT_PROOF[rule.name];
  const proofFile = implicit ? repo.tree?.find((file) => implicit.test(file.path) && !inSkippedDir(file.path)) : undefined;
  if (proofFile) return { checked: true, imported: true, detail: proofFile.path };

  const sources = Object.entries(repo.samples ?? {}).filter(([path]) => isSourcePath(path));
  for (const [path, code] of sources.sort(([a], [b]) => a.localeCompare(b))) {
    if (declared.npm.some((name) => npmImported(name, code)) || declared.python.some((name) => pythonImported(name, code))) {
      return { checked: true, imported: true, detail: path };
    }
  }
  if (sources.length < MIN_SOURCE_SAMPLES) return { checked: false, imported: false, detail: "declared, but too few source files were read to verify use" };
  return { checked: true, imported: false, detail: `declared but not imported in ${sources.length} source files read` };
}

// ---------------------------------------------------------------- secrets

/** Key formats that are secret by design. The match itself is never kept: only the file and the kind. */
export const SECRET_PATTERNS: Array<{ kind: string; pattern: RegExp }> = [
  { kind: "AWS access key", pattern: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { kind: "GitHub token", pattern: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,})\b/ },
  { kind: "OpenAI or Anthropic API key", pattern: /\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{32,}\b/ },
  { kind: "Stripe live key", pattern: /\b(?:sk|rk)_live_[A-Za-z0-9]{20,}\b/ },
  { kind: "Slack token", pattern: /\bxox[baprs]-[A-Za-z0-9-]{20,}\b/ },
  { kind: "Google API key", pattern: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { kind: "private key", pattern: /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/ },
  { kind: "database URL with a password", pattern: /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?):\/\/[^:\s/"'`]+:[^@\s"'`]{6,}@(?!localhost\b|127\.0\.0\.1\b|db\b|postgres\b|mysql\b|mongo\b)[\w.-]+/ },
];

/** A committed environment file, not a template for one. */
function isEnvFile(path: string): boolean {
  const name = (path.split("/").pop() ?? "").toLowerCase();
  return /^\.env(?:\.(?:local|production|prod|development|dev|staging))?$/.test(name);
}

export interface SecretFinding {
  file: string;
  kind: string;
}

/**
 * Secrets committed to the files DevPulse read: environment files in the
 * tree, and key patterns in the README, manifests, workflows and sampled
 * source. Firebase web config keys are public by design and skipped.
 */
export function findSecrets(repo: RepoInput): SecretFinding[] {
  const found = new Map<string, SecretFinding>();
  const paths = [...(repo.rootEntries ?? []).filter((entry) => entry.type === "blob").map((entry) => entry.name), ...(repo.tree ?? []).map((file) => file.path)];
  for (const path of paths) if (isEnvFile(path)) found.set(`${path}|env`, { file: path, kind: "environment file" });

  const texts: Array<[string, string | undefined]> = [
    ["README.md", repo.files?.readme],
    ["package.json", repo.files?.packageJson],
    ["requirements.txt", repo.files?.requirementsTxt],
    ["pyproject.toml", repo.files?.pyprojectToml],
    ...Object.entries(repo.files?.workflows ?? {}).map(([name, text]) => [`.github/workflows/${name}`, text] as [string, string]),
    ...Object.entries(repo.samples ?? {}),
  ];
  for (const [file, text] of texts) {
    if (!text) continue;
    for (const { kind, pattern } of SECRET_PATTERNS) {
      if (kind === "Google API key" && /firebaseConfig|authDomain/.test(text)) continue;
      if (pattern.test(text)) found.set(`${file}|${kind}`, { file, kind });
    }
  }
  return [...found.values()].sort((a, b) => a.file.localeCompare(b.file) || a.kind.localeCompare(b.kind));
}
