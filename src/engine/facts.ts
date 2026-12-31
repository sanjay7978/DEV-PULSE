import { findSecrets, importCheck, needsImport, type SecretFinding, testProof, type TestProof } from "./evidence";
import { type FieldId, repoFields } from "./fields";
import { type Capability, MARKUP_LANGUAGES, TECH_RULES, type TechRule } from "./rules";
import type { EvidenceSource, RepoInput } from "./types";

/**
 * Per-repository facts extracted from manifests, the root file listing,
 * workflows, and language stats. Everything here is structural: README prose
 * is only used for weak technology mentions and README quality checks.
 */
export interface RepoFacts {
  repo: RepoInput;
  dependencies: Set<string>;
  /** Technology name → strongest evidence source in this repo. */
  strongTech: Map<string, EvidenceSource>;
  weakTech: Map<string, EvidenceSource>;
  capabilities: Set<Capability>;
  /** Fields that dependencies don't show (systems, native apps, packages…), with what proves each. */
  fields: Map<FieldId, string>;
  /** Declared dependencies that the source files read never import: shown, not scored. Technology → reason. */
  unusedDependencies: Map<string, string>;
  unverifiedDependencies: Map<string, string>;
  /** Code-backed technologies proven by an import or a file only they use. Technology → file. */
  importedIn: Map<string, string>;
  /** Name-based test signs (test folders, runners, an npm test script); `testProof` decides the score. */
  tests: string[];
  testProof: TestProof;
  /** Committed secrets: file and kind only, never the value. */
  secrets: SecretFinding[];
  ci: string[];
  typeSafety: string[];
  containers: string[];
  codeBytes: number;
  readme: ReadmeFacts | null;
}

export interface ReadmeFacts {
  /** Characters of prose after removing badges, images, HTML, and links. */
  contentLength: number;
  headingCount: number;
  hasCodeBlock: boolean;
  hasSetupSection: boolean;
  isBoilerplate: boolean;
}

const BOILERPLATE_PATTERNS = [
  /Getting Started with Create React App/i,
  /This template provides a minimal setup to get React working in Vite/i,
  /This is a \[Next\.js\]\(https:\/\/nextjs\.org\/?\) project bootstrapped with/i,
  /This project was generated with \[Angular CLI\]/i,
  /This template should help get you started developing with Vue 3/i,
];

/** Root directories that count as tests. Exported so the proof drawer finds the same ones. */
export const TEST_DIRECTORIES = new Set(["test", "tests", "__tests__", "spec", "e2e", "cypress", "playwright"]);
export const TYPE_CONFIGS = new Set(["tsconfig.json", "mypy.ini", "pyrightconfig.json", "py.typed"]);

export function normalizePythonName(name: string): string {
  return name.toLowerCase().replace(/_/g, "-").trim();
}

export function parsePackageJson(text: string | undefined): { dependencies: string[]; hasTestScript: boolean } {
  if (!text) return { dependencies: [], hasTestScript: false };
  try {
    const json = JSON.parse(text) as Record<string, unknown>;
    const dependencies = ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"].flatMap(
      (field) => {
        const value = json[field];
        return value && typeof value === "object" ? Object.keys(value as Record<string, unknown>) : [];
      },
    );
    const scripts = (json.scripts ?? {}) as Record<string, unknown>;
    const test = typeof scripts.test === "string" ? scripts.test : "";
    // npm init's placeholder: "echo \"Error: no test specified\" && exit 1"
    const hasTestScript = test.length > 0 && !/no test specified/i.test(test);
    return { dependencies, hasTestScript };
  } catch {
    return { dependencies: [], hasTestScript: false };
  }
}

export function parseRequirements(text: string | undefined): string[] {
  if (!text) return [];
  return text
    .split("\n")
    .map((line) => line.replace(/#.*/, "").trim())
    .filter((line) => line && !line.startsWith("-"))
    .map((line) => normalizePythonName(line.split(/[\s<>=!~;[@]/)[0] ?? ""))
    .filter(Boolean);
}

export function parsePyproject(text: string | undefined): string[] {
  if (!text) return [];
  const names = new Set<string>();
  // PEP 621: dependencies = ["fastapi>=0.1", ...] (also optional-dependencies groups)
  for (const block of text.matchAll(/dependencies\s*=\s*\[([\s\S]*?)\]/g)) {
    for (const item of block[1].matchAll(/["']([A-Za-z0-9_.-]+)/g)) names.add(normalizePythonName(item[1]));
  }
  // Poetry: [tool.poetry.dependencies] / [tool.poetry.group.*.dependencies] tables
  for (const table of text.matchAll(/\[tool\.poetry(?:\.group\.[\w-]+)?\.(?:dev-)?dependencies\]([\s\S]*?)(?=\n\[|$)/g)) {
    for (const line of table[1].matchAll(/^\s*([A-Za-z0-9_.-]+)\s*=/gm)) names.add(normalizePythonName(line[1]));
  }
  names.delete("python");
  return [...names];
}

export function analyzeReadme(text: string | undefined): ReadmeFacts | null {
  if (!text) return null;
  const prose = text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/!\[[^\]]*]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)]\([^)]*\)/g, "$1")
    .replace(/[#>*_`|-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const headings = text.match(/^#{1,4}\s+\S.*$/gm) ?? [];
  return {
    contentLength: prose.length,
    headingCount: headings.length,
    hasCodeBlock: /```/.test(text),
    hasSetupSection: headings.some((heading) => /install|setup|getting started|usage|run(ning)? locally|quick ?start/i.test(heading)),
    isBoilerplate: text.length < 3_000 && BOILERPLATE_PATTERNS.some((pattern) => pattern.test(text)),
  };
}

function npmMatches(rule: TechRule, dependency: string): boolean {
  return (rule.npm ?? []).some((name) =>
    name.endsWith("/*") ? dependency.startsWith(name.slice(0, -1)) : dependency === name,
  );
}

function fileMatches(rule: TechRule, entryName: string): boolean {
  const lower = entryName.toLowerCase();
  return (rule.files ?? []).some((pattern) =>
    pattern.startsWith("*.") ? lower.endsWith(pattern.slice(1).toLowerCase()) : lower === pattern.toLowerCase(),
  );
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Case-sensitive whole-word match, so "Express" in prose doesn't match "express delivery". */
export function aliasPattern(alias: string): RegExp {
  return new RegExp(`(?<![\\w.])${escapeRegExp(alias)}(?![\\w])`);
}

const ALIAS_PATTERNS = new Map(TECH_RULES.map((rule) => [rule.name, rule.aliases.map(aliasPattern)]));

function topicMatches(rule: TechRule, topic: string): boolean {
  const normalized = topic.toLowerCase().replace(/[-_.\s]/g, "");
  return [rule.name, ...rule.aliases].some((alias) => alias.toLowerCase().replace(/[-_.\s]/g, "") === normalized);
}

export function extractRepoFacts(repo: RepoInput): RepoFacts {
  const files = repo.files ?? {};
  const rootNames = (repo.rootEntries ?? []).map((entry) => entry.name);
  const npm = parsePackageJson(files.packageJson);
  const python = [...parseRequirements(files.requirementsTxt), ...parsePyproject(files.pyprojectToml)];
  const dependencies = new Set([...npm.dependencies, ...python]);
  const workflowText = Object.values(files.workflows ?? {}).join("\n");

  const strongTech = new Map<string, EvidenceSource>();
  const weakTech = new Map<string, EvidenceSource>();
  const capabilities = new Set<Capability>();
  const unusedDependencies = new Map<string, string>();
  const unverifiedDependencies = new Map<string, string>();
  const importedIn = new Map<string, string>();

  for (const rule of TECH_RULES) {
    let source: EvidenceSource | undefined;
    const declared = {
      npm: npm.dependencies.filter((dependency) => npmMatches(rule, dependency)),
      python: python.filter((dependency) => (rule.python ?? []).includes(dependency)),
    };
    if (declared.npm.length > 0 || declared.python.length > 0) source = "dependency";
    else if (rootNames.some((name) => fileMatches(rule, name))) source = "config-file";
    else if (rule.workflow?.some((pattern) => pattern.test(workflowText))) source = "workflow";

    if (source === "dependency" && needsImport(rule)) {
      const check = importCheck(rule, declared, repo);
      if (check.checked && check.imported) importedIn.set(rule.name, check.detail);
      if (!check.imported) {
        // A dependency nothing imports is a mention, not a skill, unless a config file or workflow proves it.
        if (rootNames.some((name) => fileMatches(rule, name))) source = "config-file";
        else if (rule.workflow?.some((pattern) => pattern.test(workflowText))) source = "workflow";
        else {
          const notes = check.checked ? unusedDependencies : unverifiedDependencies;
          notes.set(rule.name, check.detail);
          weakTech.set(rule.name, "dependency");
          continue;
        }
      }
    }

    if (source) {
      strongTech.set(rule.name, source);
      if (rule.capability) capabilities.add(rule.capability);
      continue;
    }
    if (repo.topics.some((topic) => topicMatches(rule, topic))) weakTech.set(rule.name, "topic");
    else if (files.readme && ALIAS_PATTERNS.get(rule.name)?.some((pattern) => pattern.test(files.readme as string))) {
      weakTech.set(rule.name, "readme");
    }
  }

  const workflowNames = Object.keys(files.workflows ?? {});
  const ci = workflowNames.filter((name) => /\brun:|uses:\s*actions\/setup-/.test(files.workflows?.[name] ?? ""));
  if (ci.length > 0) strongTech.set("GitHub Actions", "workflow");

  const tests = [
    ...rootNames.filter((name) => TEST_DIRECTORIES.has(name.toLowerCase())).map((name) => `${name}/ directory`),
    ...[...strongTech.keys()].filter((name) => TECH_RULES.find((rule) => rule.name === name)?.category === "testing"),
    ...(npm.hasTestScript ? ["npm test script"] : []),
  ];

  const codeBytes = Object.entries(repo.languages)
    .filter(([language]) => !MARKUP_LANGUAGES.has(language))
    .reduce((sum, [, bytes]) => sum + bytes, 0);
  const typescriptShare = codeBytes > 0 ? (repo.languages.TypeScript ?? 0) / codeBytes : 0;
  const typeSafety = [
    ...rootNames.filter((name) => TYPE_CONFIGS.has(name.toLowerCase())),
    ...(typescriptShare >= 0.3 ? [`${Math.round(typescriptShare * 100)}% TypeScript`] : []),
    ...(dependencies.has("mypy") || dependencies.has("pyright") ? ["Python type checker"] : []),
  ];
  const containers = rootNames.filter((name) => (TECH_RULES.find((rule) => rule.name === "Docker")?.files ?? []).includes(name));

  return {
    repo,
    dependencies,
    strongTech,
    weakTech,
    capabilities,
    fields: repoFields(repo),
    unusedDependencies,
    unverifiedDependencies,
    importedIn,
    tests: [...new Set(tests)],
    testProof: testProof(repo, [...new Set(tests)]),
    secrets: findSecrets(repo),
    ci,
    typeSafety: [...new Set(typeSafety)],
    containers,
    codeBytes,
    readme: analyzeReadme(files.readme),
  };
}
