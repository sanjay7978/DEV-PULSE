import { findUngroundedTechnologies } from "@/engine";
import { normalizePythonName, TEST_DIRECTORIES, TYPE_CONFIGS } from "@/engine/facts";
import { TECH_RULES, type TechRule } from "@/engine/rules";
import type { AnalysisResult } from "@/lib/schemas";

/**
 * "Show me the code": finds the exact lines that prove a claim in a repo.
 * Pure. It re-applies the engine's own rules (TECH_RULES, test directories,
 * CI workflows, type configs, Dockerfiles) to the repo's files, so the drawer
 * shows the same evidence that earned the points. The GitHub fetch lives in
 * src/services/github/proof-files.ts.
 */

/** Bump when the locator or the snippet shape changes; it keys the proof cache. */
export const PROOF_VERSION = "2026.10.1";

export type ProofClaim = { kind: "tech"; name: string } | { kind: "tests" } | { kind: "ci" } | { kind: "types" } | { kind: "containers" };

export const CONTEXT_LINES = 3;
export const MAX_SNIPPET_LINES = 40;
export const MAX_FILE_CHARS = 100_000;
const MAX_SNIPPETS = 3;
const HEAD_LINES = 15;
const MAX_LISTING = 12;

export function claimKey(claim: ProofClaim): string {
  return claim.kind === "tech" ? `tech:${claim.name}` : claim.kind;
}

export function parseClaim(value: string): ProofClaim | null {
  if (value === "tests" || value === "ci" || value === "types" || value === "containers") return { kind: value };
  if (value.startsWith("tech:")) {
    const name = value.slice(5);
    return TECH_RULES.some((rule) => rule.name === name) ? { kind: "tech", name } : null;
  }
  return null;
}

export function claimLabel(claim: ProofClaim): string {
  switch (claim.kind) {
    case "tech":
      return claim.name;
    case "tests":
      return "Automated tests";
    case "ci":
      return "Continuous integration";
    case "types":
      return "Static typing";
    case "containers":
      return "Containerization";
  }
}

// ---------------------------------------------------------------------------
// Which claims a report makes, so the API only ever reads files it vouches for

function signalRepos(report: Pick<AnalysisResult, "scoring">, signalId: string): Set<string> {
  const repos = new Set<string>();
  for (const category of report.scoring.categories) {
    for (const signal of category.signals) if (signal.id === signalId) for (const evidence of signal.evidence) repos.add(evidence.repo);
  }
  return repos;
}

/** Every claim the report makes about one repo, in the order the drawer shows them. */
export function claimsForRepo(report: Pick<AnalysisResult, "projects" | "scoring">, repo: string): ProofClaim[] {
  const project = report.projects.find((item) => item.name === repo);
  if (!project || project.classification === "fork" || project.classification === "empty") return [];
  const claims: ProofClaim[] = project.technologies.filter((name) => TECH_RULES.some((rule) => rule.name === name) && name !== "GitHub Actions").map((name) => ({ kind: "tech", name }));
  if (project.practices.tests) claims.push({ kind: "tests" });
  if (project.practices.ci) claims.push({ kind: "ci" });
  if (signalRepos(report, "type-safety").has(repo)) claims.push({ kind: "types" });
  if (signalRepos(report, "containers").has(repo)) claims.push({ kind: "containers" });
  return claims;
}

/** Whether the report makes this claim about this repo. GitHub Actions is the CI claim. */
export function allowedClaim(report: Pick<AnalysisResult, "projects" | "scoring">, repo: string, claim: ProofClaim): boolean {
  const normalized: ProofClaim = claim.kind === "tech" && claim.name === "GitHub Actions" ? { kind: "ci" } : claim;
  return claimsForRepo(report, repo).some((item) => claimKey(item) === claimKey(normalized));
}

/** Repos the report says use a technology (for "React in 3 repos" tabs). */
export function reposForTechnology(report: Pick<AnalysisResult, "projects" | "scoring">, name: string): string[] {
  return report.projects.filter((project) => allowedClaim(report, project.name, { kind: "tech", name })).map((project) => project.name);
}

// ---------------------------------------------------------------------------
// Files and snippets

export interface ProofEntry {
  name: string;
  type: "blob" | "tree";
}

export interface ProofFiles {
  /** The commit the files were read at. */
  commit: string;
  root: ProofEntry[];
  /** File path → text, for the files that were fetched. */
  texts: Record<string, string>;
  /** Directory path → its entries, for test directories. */
  trees: Record<string, ProofEntry[]>;
}

export interface ProofLine {
  n: number;
  text: string;
  hit: boolean;
}

export interface ProofSnippet {
  path: string;
  /** "file" shows lines of a file; "listing" shows a directory's entries. */
  kind: "file" | "listing";
  lines: ProofLine[];
  /** Why these lines count, in one plain sentence. */
  reason: string;
}

export interface LocatedProof {
  found: boolean;
  snippets: ProofSnippet[];
}

const DEPENDENCY_FIELDS = new Set(["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"]);
const WORKFLOW_DIR = ".github/workflows";
export const TEST_FILE = /(^test_.*\.py$|_test\.py$|\.(test|spec)\.[cm]?[jt]sx?$|_test\.go$|Test\.java$)/i;
const TEST_LINE = /\b(describe|it|test)\s*\(|\bdef test_|\bassert\b|\bexpect\s*\(/;
const CI_LINE = /^\s*-?\s*(run:|uses:)/;
const CONTAINER_LINE = /^\s*(FROM|RUN|CMD|ENTRYPOINT|COPY|services:|image:|build:)/i;

/** Text worth showing: not too big, not binary. */
function readable(text: string | undefined): string | null {
  if (typeof text !== "string" || text.length > MAX_FILE_CHARS || text.includes("\u0000")) return null;
  return text;
}

/**
 * Cuts a file down to its hits with a few lines of context around each.
 * Overlapping windows merge; the result is capped at MAX_SNIPPET_LINES.
 */
export function windowLines(text: string, hits: number[], context = CONTEXT_LINES): ProofLine[] {
  const lines = text.split(/\r?\n/);
  if (lines.at(-1) === "") lines.pop();
  const hitSet = new Set(hits);
  const keep = new Set<number>();
  for (const hit of [...hitSet].sort((a, b) => a - b)) {
    for (let index = Math.max(0, hit - context); index <= Math.min(lines.length - 1, hit + context); index += 1) keep.add(index);
  }
  return [...keep]
    .sort((a, b) => a - b)
    .slice(0, MAX_SNIPPET_LINES)
    .map((index) => ({ n: index + 1, text: lines[index], hit: hitSet.has(index) }));
}

function headLines(text: string, isHit: (line: string, index: number) => boolean, count = HEAD_LINES): ProofLine[] {
  const lines = text.split(/\r?\n/).slice(0, count);
  if (lines.at(-1) === "") lines.pop();
  return lines.map((line, index) => ({ n: index + 1, text: line, hit: isHit(line, index) }));
}

export function npmNameMatches(rule: TechRule, name: string): boolean {
  return (rule.npm ?? []).some((pattern) => (pattern.endsWith("/*") ? name.startsWith(pattern.slice(0, -1)) : name === pattern));
}

/**
 * Line indexes of dependency entries in package.json whose package name
 * passes `matches`. Only keys directly inside a dependency block count, so a
 * script or a comment that mentions "react" never does.
 */
export function packageJsonDependencyLines(text: string, matches: (name: string) => boolean): number[] {
  const hits: number[] = [];
  let depth = 0;
  let section: string | null = null;
  text.split(/\r?\n/).forEach((line, index) => {
    const key = line.match(/^\s*"([^"]+)"\s*:/)?.[1];
    if (depth === 1 && key) section = key;
    if (depth === 2 && key && section && DEPENDENCY_FIELDS.has(section) && matches(key)) hits.push(index);
    const structure = line.replace(/"(?:[^"\\]|\\.)*"/g, "");
    depth += (structure.match(/[{[]/g) ?? []).length - (structure.match(/[}\]]/g) ?? []).length;
  });
  return hits;
}

/** The "test" script line inside "scripts" of package.json. */
function packageJsonScriptLine(text: string, script: string): number[] {
  const hits: number[] = [];
  let depth = 0;
  let section: string | null = null;
  text.split(/\r?\n/).forEach((line, index) => {
    const key = line.match(/^\s*"([^"]+)"\s*:/)?.[1];
    if (depth === 1 && key) section = key;
    if (depth === 2 && section === "scripts" && key === script && !/no test specified/i.test(line)) hits.push(index);
    const structure = line.replace(/"(?:[^"\\]|\\.)*"/g, "");
    depth += (structure.match(/[{[]/g) ?? []).length - (structure.match(/[}\]]/g) ?? []).length;
  });
  return hits;
}

function requirementsLines(text: string, names: string[]): number[] {
  const wanted = new Set(names);
  const hits: number[] = [];
  text.split(/\r?\n/).forEach((line, index) => {
    const clean = line.replace(/#.*/, "").trim();
    if (!clean || clean.startsWith("-")) return;
    if (wanted.has(normalizePythonName(clean.split(/[\s<>=!~;[@]/)[0] ?? ""))) hits.push(index);
  });
  return hits;
}

function pyprojectLines(text: string, names: string[]): number[] {
  const wanted = new Set(names);
  const hits: number[] = [];
  text.split(/\r?\n/).forEach((line, index) => {
    if (/^\s*#/.test(line)) return;
    const quoted = [...line.matchAll(/["']([A-Za-z0-9_.-]+)/g)].map((match) => normalizePythonName(match[1]));
    const poetry = line.match(/^\s*([A-Za-z0-9_.-]+)\s*=/)?.[1];
    if (quoted.some((name) => wanted.has(name)) || (poetry && wanted.has(normalizePythonName(poetry)))) hits.push(index);
  });
  return hits;
}

function fileMatches(rule: TechRule, name: string): boolean {
  const lower = name.toLowerCase();
  return (rule.files ?? []).some((pattern) => (pattern.startsWith("*.") ? lower.endsWith(pattern.slice(1).toLowerCase()) : lower === pattern.toLowerCase()));
}

function workflowFiles(files: ProofFiles): Array<[string, string]> {
  return Object.entries(files.texts)
    .filter(([path]) => path.startsWith(`${WORKFLOW_DIR}/`) && /\.ya?ml$/i.test(path))
    .sort(([a], [b]) => a.localeCompare(b))
    .flatMap(([path, text]) => {
      const content = readable(text);
      return content ? [[path, content] as [string, string]] : [];
    });
}

function fileSnippet(path: string, text: string, hits: number[], reason: string): ProofSnippet | null {
  if (hits.length === 0) return null;
  return { path, kind: "file", lines: windowLines(text, hits), reason };
}

function listingSnippet(path: string, entries: ProofEntry[], isHit: (entry: ProofEntry) => boolean, reason: string): ProofSnippet {
  const sorted = [...entries].sort((a, b) => Number(isHit(b)) - Number(isHit(a)) || a.name.localeCompare(b.name)).slice(0, MAX_LISTING);
  return {
    path,
    kind: "listing",
    lines: sorted.map((entry, index) => ({ n: index + 1, text: entry.type === "tree" ? `${entry.name}/` : entry.name, hit: isHit(entry) })),
    reason,
  };
}

/** Snippets proving a technology: its dependency line, its config file, or its workflow step. */
function techSnippets(rule: TechRule, files: ProofFiles): ProofSnippet[] {
  const snippets: ProofSnippet[] = [];
  const packageJson = readable(files.texts["package.json"]);
  if (packageJson && rule.npm) {
    const hits = packageJsonDependencyLines(packageJson, (name) => npmNameMatches(rule, name));
    const names = hits.map((index) => packageJson.split(/\r?\n/)[index].match(/"([^"]+)"/)?.[1]).filter(Boolean);
    const snippet = fileSnippet("package.json", packageJson, hits, `package.json lists ${names.map((name) => `"${name}"`).join(", ")} as ${hits.length === 1 ? "a dependency" : "dependencies"}.`);
    if (snippet) snippets.push(snippet);
  }
  for (const [path, parse] of [
    ["requirements.txt", requirementsLines],
    ["pyproject.toml", pyprojectLines],
  ] as const) {
    const text = readable(files.texts[path]);
    if (!text || !rule.python) continue;
    const snippet = fileSnippet(path, text, parse(text, rule.python), `${path} installs ${rule.name}'s Python package.`);
    if (snippet) snippets.push(snippet);
  }
  for (const entry of files.root.filter((item) => fileMatches(rule, item.name))) {
    const text = entry.type === "blob" ? readable(files.texts[entry.name]) : null;
    if (text) snippets.push({ path: entry.name, kind: "file", lines: headLines(text, (_, index) => index === 0), reason: `The repo has a ${entry.name} file, which only ${rule.name} projects use.` });
    else snippets.push(listingSnippet("/", files.root, (item) => item.name === entry.name, `The repo's root has ${entry.type === "tree" ? "a" : "the"} ${entry.name}${entry.type === "tree" ? "/ folder" : " file"} that ${rule.name} uses.`));
  }
  for (const pattern of rule.workflow ?? []) {
    for (const [path, text] of workflowFiles(files)) {
      const hits = text.split(/\r?\n/).flatMap((line, index) => (pattern.test(line) ? [index] : []));
      const snippet = fileSnippet(path, text, hits, `The ${path.split("/").pop()} workflow uses ${rule.name}.`);
      if (snippet) snippets.push(snippet);
    }
  }
  return snippets;
}

/**
 * The commands a workflow runs, test and build steps first. A block
 * (`run: |`) contributes its first line.
 */
export function runCommands(lines: string[], limit = 2): string[] {
  const commands = lines.flatMap((line, index) => {
    const value = line.match(/^\s*-?\s*run:\s*(.*)$/)?.[1]?.trim();
    if (value === undefined) return [];
    if (value && !/^[|>][+-]?$/.test(value)) return [value];
    const next = lines.slice(index + 1).find((item) => item.trim());
    return next ? [next.trim()] : [];
  });
  const important = (command: string) => (/(test|jest|build|lint|check|tsc|mypy)/i.test(command) ? 0 : 1);
  return commands
    .map((command, index) => ({ command, index }))
    .sort((a, b) => important(a.command) - important(b.command) || a.index - b.index)
    .slice(0, limit)
    .map((item) => item.command.length > 60 ? `${item.command.slice(0, 59)}…` : item.command);
}

function ciSnippets(files: ProofFiles): ProofSnippet[] {
  return workflowFiles(files)
    .filter(([, text]) => /\brun:|uses:\s*actions\/setup-/.test(text))
    .flatMap(([path, text]) => {
      const lines = text.split(/\r?\n/);
      const hits = lines.flatMap((line, index) => (CI_LINE.test(line) ? [index] : []));
      const commands = runCommands(lines);
      const reason = commands.length > 0 ? `${path} runs ${commands.map((command) => `\`${command}\``).join(" and ")} automatically on GitHub Actions.` : `${path} sets up a build on GitHub Actions.`;
      const snippet = fileSnippet(path, text, hits, reason);
      return snippet ? [snippet] : [];
    });
}

function testSnippets(files: ProofFiles): ProofSnippet[] {
  const snippets: ProofSnippet[] = [];
  for (const directory of files.root.filter((entry) => entry.type === "tree" && TEST_DIRECTORIES.has(entry.name.toLowerCase()))) {
    const entries = files.trees[directory.name] ?? [];
    if (entries.length === 0) continue;
    const testFiles = entries.filter((entry) => entry.type === "blob" && TEST_FILE.test(entry.name));
    snippets.push(listingSnippet(`${directory.name}/`, entries, (entry) => testFiles.includes(entry), `The ${directory.name}/ folder holds ${testFiles.length > 0 ? `${testFiles.length} test ${testFiles.length === 1 ? "file" : "files"}` : "the repo's tests"}.`));
    const first = testFiles.map((entry) => ({ path: `${directory.name}/${entry.name}`, text: readable(files.texts[`${directory.name}/${entry.name}`]) })).find((item) => item.text);
    if (first?.text) {
      const hits = first.text.split(/\r?\n/).flatMap((line, index) => (TEST_LINE.test(line) ? [index] : []));
      const snippet = fileSnippet(first.path, first.text, hits.slice(0, 8), `${first.path} defines test cases with assertions.`);
      if (snippet) snippets.push(snippet);
    }
  }
  for (const rule of TECH_RULES.filter((item) => item.category === "testing")) {
    for (const snippet of techSnippets(rule, files)) snippets.push({ ...snippet, reason: `${snippet.reason} ${rule.name} is a test framework.` });
  }
  const packageJson = readable(files.texts["package.json"]);
  if (packageJson) {
    const snippet = fileSnippet("package.json", packageJson, packageJsonScriptLine(packageJson, "test"), "package.json defines a real `npm test` script.");
    if (snippet) snippets.push(snippet);
  }
  return dedupe(snippets);
}

function typeSnippets(files: ProofFiles): ProofSnippet[] {
  const snippets: ProofSnippet[] = [];
  for (const entry of files.root.filter((item) => item.type === "blob" && TYPE_CONFIGS.has(item.name.toLowerCase()))) {
    const text = readable(files.texts[entry.name]);
    if (text) snippets.push({ path: entry.name, kind: "file", lines: headLines(text, (line) => /strict|"compilerOptions"|disallow|check/i.test(line)), reason: `${entry.name} turns on static type checking.` });
    else snippets.push(listingSnippet("/", files.root, (item) => item.name === entry.name, `The repo has a ${entry.name} file for static types.`));
  }
  const checkers = ["mypy", "pyright"];
  for (const [path, parse] of [
    ["requirements.txt", requirementsLines],
    ["pyproject.toml", pyprojectLines],
  ] as const) {
    const text = readable(files.texts[path]);
    const snippet = text ? fileSnippet(path, text, parse(text, checkers), `${path} installs a Python type checker.`) : null;
    if (snippet) snippets.push(snippet);
  }
  return snippets;
}

function containerSnippets(files: ProofFiles): ProofSnippet[] {
  const docker = TECH_RULES.find((rule) => rule.name === "Docker")!;
  return files.root
    .filter((entry) => entry.type === "blob" && fileMatches(docker, entry.name))
    .flatMap((entry) => {
      const text = readable(files.texts[entry.name]);
      if (!text) return [];
      const hits = text.split(/\r?\n/).flatMap((line, index) => (CONTAINER_LINE.test(line) ? [index] : []));
      return [{ path: entry.name, kind: "file" as const, lines: hits.length > 0 ? windowLines(text, hits.slice(0, 10), 1) : headLines(text, () => false), reason: `${entry.name} packages the app as a container.` }];
    });
}

function dedupe(snippets: ProofSnippet[]): ProofSnippet[] {
  const seen = new Set<string>();
  return snippets.filter((snippet) => {
    const key = `${snippet.path}|${snippet.lines.map((line) => line.n).join(",")}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** The lines that prove a claim, or `found: false` when the files no longer show it. */
export function locateProof(claim: ProofClaim, files: ProofFiles): LocatedProof {
  let snippets: ProofSnippet[] = [];
  if (claim.kind === "tech" && claim.name === "GitHub Actions") snippets = ciSnippets(files);
  else if (claim.kind === "tech") {
    const rule = TECH_RULES.find((item) => item.name === claim.name);
    snippets = rule ? techSnippets(rule, files) : [];
  } else if (claim.kind === "ci") snippets = ciSnippets(files);
  else if (claim.kind === "tests") snippets = testSnippets(files);
  else if (claim.kind === "types") snippets = typeSnippets(files);
  else snippets = containerSnippets(files);
  const kept = dedupe(snippets).slice(0, MAX_SNIPPETS);
  return { found: kept.length > 0, snippets: kept };
}

/** Which extra paths the locator needs after the first fetch (config files, test directories, Dockerfiles). */
export function proofTargets(claim: ProofClaim, root: ProofEntry[]): { blobs: string[]; trees: string[] } {
  const blobs = new Set<string>();
  const trees = new Set<string>();
  const addRule = (rule: TechRule) => root.filter((entry) => entry.type === "blob" && fileMatches(rule, entry.name)).forEach((entry) => blobs.add(entry.name));
  if (claim.kind === "tech") {
    const rule = TECH_RULES.find((item) => item.name === claim.name);
    if (rule) addRule(rule);
  }
  if (claim.kind === "tests") {
    root.filter((entry) => entry.type === "tree" && TEST_DIRECTORIES.has(entry.name.toLowerCase())).forEach((entry) => trees.add(entry.name));
    TECH_RULES.filter((rule) => rule.category === "testing").forEach(addRule);
  }
  if (claim.kind === "types") root.filter((entry) => entry.type === "blob" && TYPE_CONFIGS.has(entry.name.toLowerCase())).forEach((entry) => blobs.add(entry.name));
  if (claim.kind === "containers") addRule(TECH_RULES.find((rule) => rule.name === "Docker")!);
  return { blobs: [...blobs], trees: [...trees] };
}

/** The permalink for a snippet at the exact commit, with its line range. */
export function snippetUrl(repoUrl: string, commit: string, snippet: Pick<ProofSnippet, "path" | "kind" | "lines">): string {
  if (snippet.kind === "listing") {
    const path = snippet.path === "/" ? "" : snippet.path.replace(/\/$/, "");
    return path ? `${repoUrl}/tree/${commit}/${path}` : `${repoUrl}/tree/${commit}`;
  }
  const hits = snippet.lines.filter((line) => line.hit).map((line) => line.n);
  const lines = hits.length > 0 ? hits : snippet.lines.map((line) => line.n);
  const from = Math.min(...lines);
  const to = Math.max(...lines);
  return `${repoUrl}/blob/${commit}/${snippet.path}#L${from}${to > from ? `-L${to}` : ""}`;
}

// ---------------------------------------------------------------------------
// The grounding check for the optional AI explanation

export const MAX_EXPLANATION_WORDS = 60;
const INJECTION = /(https?:\/\/|www\.|[<>{}]|\b(ignore|instructions?|system prompt|as an ai)\b)/i;

export type ExplanationRejection = "empty" | "too-long" | "injection" | "unknown-technology" | "invented-number";

/**
 * Accepts an AI explanation only if every technology it names is one the
 * repo is proven to use (or a language it's written in) and every number in
 * it appears in the code shown.
 */
export function checkExplanation(text: string, { allowed, snippets }: { allowed: string[]; snippets: ProofSnippet[] }): { ok: true } | { ok: false; reason: ExplanationRejection } {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return { ok: false, reason: "empty" };
  if (words.length > MAX_EXPLANATION_WORDS) return { ok: false, reason: "too-long" };
  if (INJECTION.test(text)) return { ok: false, reason: "injection" };
  // File names and identifiers from the code can contain anything; check the prose around them.
  const code = snippets.flatMap((snippet) => [snippet.path, ...snippet.lines.map((line) => line.text)]).join("\n");
  const prose = text.replace(/`[^`]*`/g, " ");
  if (findUngroundedTechnologies(prose, allowed).length > 0) return { ok: false, reason: "unknown-technology" };
  const numbers = new Set(code.match(/\d+(?:\.\d+)*/g) ?? []);
  if ((prose.match(/\d+(?:\.\d+)*/g) ?? []).some((number) => !numbers.has(number))) return { ok: false, reason: "invented-number" };
  return { ok: true };
}

/** Technologies an explanation may name for a repo: its code-backed technologies and the languages it's written in. */
export function allowedTechnologies(report: Pick<AnalysisResult, "projects" | "technologies">, repo: string): string[] {
  const project = report.projects.find((item) => item.name === repo);
  const languages = report.technologies.filter((technology) => technology.category === "language" && technology.repos.includes(repo)).map((technology) => technology.name);
  return [...new Set([...(project?.technologies ?? []), ...languages])];
}
