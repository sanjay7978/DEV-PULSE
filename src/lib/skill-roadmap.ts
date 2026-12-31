import { SCORING_CONFIG } from "@/engine/config";
import { CI_FRESH_DAYS, MIN_TEST_FILES, needsImport } from "@/engine/evidence";
import type { FixKind } from "@/engine/fix-kinds";
import { TECH_RULES, type TechRule } from "@/engine/rules";
import { fixKindLabel } from "@/lib/fix-plan";
import { alternativesOf, type Canonical, canonicalizeRequirement, LANGUAGE_DEMONSTRATED_SHARE, matchJob, matchOne, requirementKey, WEIGHT } from "@/lib/job-match";
import type { AnalysisResult, JobRequirement, RequirementMatch } from "@/lib/schemas";
import { listPhrase } from "@/lib/three-way-match";

/**
 * The skill-gap roadmap: a job's missing requirements turned into a few
 * ordered milestones, each with the exact rule DevPulse uses to detect it.
 * Pure and deterministic, no AI. Milestones aren't stored: they're rebuilt
 * from the saved requirements and the latest report on every view, so a
 * milestone turns "done" only when the code shows it.
 */

/** A saved requirement: what the job asked for, whether the resume claimed it, and whether it was missing when the roadmap was made. */
export interface RoadmapRequirement extends JobRequirement {
  onResume: boolean;
  target: boolean;
}

export type MilestoneKind = "prove" | "upgrade" | "build" | "language";
export type MilestoneStatus = "done" | "in-progress" | "todo";
export type Effort = "S" | "M" | "L";

export interface MilestoneItem {
  name: string;
  importance: JobRequirement["importance"];
  key: string;
  /** What the job names, as DevPulse knows it ("LLMs" → "LangChain" when that's the suggested member). */
  via: string;
  /** How DevPulse detects it, in plain words. */
  rule: string;
  onResume: boolean;
  status: RequirementMatch["status"];
  /** Real code shows some of it, but not enough yet. A README mention never counts. */
  started: boolean;
  /** Repos that show it (code), or only mention it. */
  repos: string[];
}

export interface Milestone {
  id: string;
  kind: MilestoneKind;
  title: string;
  effort: Effort;
  where: { repo: string; url: string } | null;
  steps: string[];
  /** Changes to this repo that "Fix my profile" already has ready. */
  fixes: FixKind[];
  items: MilestoneItem[];
  status: MilestoneStatus;
  /** GitHub fit once this and every earlier milestone are done. */
  fitAfter: number | null;
}

export interface Roadmap {
  milestones: Milestone[];
  now: { fit: number | null; required: { demonstrated: number; assessable: number }; backed: number | null };
  done: { fit: number | null; required: { demonstrated: number; assessable: number }; backed: number | null };
  completed: number;
}

type Report = AnalysisResult;
type Ecosystem = "npm" | "python";

const UPGRADE_PRACTICES = new Set(["tests", "ci", "type-safety", "containers", "readme-depth", "live-demo"]);
const EFFORT_COST: Record<Effort, number> = { S: 1, M: 2, L: 3 };
const KIND_ORDER: Record<MilestoneKind, number> = { prove: 0, upgrade: 1, build: 2, language: 3 };
/** The "Fix my profile" change that covers each practice. */
const FIX_FOR_PRACTICE: Record<string, FixKind> = { tests: "tests", ci: "ci", "type-safety": "types", containers: "docker", "readme-depth": "readme", "live-demo": "demo" };
const ruleFor = (name: string): TechRule | undefined => TECH_RULES.find((rule) => rule.name === name);

/** Which package world the profile lives in, from its language share. */
export function profileEcosystem(report: Pick<Report, "languageShare">): Ecosystem {
  const share = (language: string) => report.languageShare[language] ?? 0;
  return share("Python") + share("Jupyter Notebook") > share("JavaScript") + share("TypeScript") ? "python" : "npm";
}

/** The concrete technology a requirement should be proved with: itself, or for a family the member that fits the profile. */
export function proofTechnology(canonical: Canonical, ecosystem: Ecosystem): string | null {
  if (canonical.type === "technology") return canonical.name;
  if (canonical.type !== "group") return null;
  const fits = (name: string) => Boolean(ruleFor(name)?.[ecosystem]);
  return canonical.members.find(fits) ?? canonical.members[0] ?? null;
}

const code = (value: string) => `\`${value}\``;

/** A dependency that proves a technology, in words; libraries must be imported too (`needsImport`). */
function packageRule(rule: TechRule, ecosystem: Ecosystem): string | null {
  const say = (name: string | undefined, manifest: string) => {
    if (!name) return null;
    const listed = name.endsWith("/*") ? `An ${code(name)} package in ${manifest}` : `${code(name)} in ${manifest}`;
    return needsImport(rule) ? `${listed} and imported in your source code` : listed;
  };
  const npm = say(rule.npm?.[0], "package.json");
  const python = say(rule.python?.[0], "requirements.txt or pyproject.toml");
  return ecosystem === "python" ? (python ?? npm) : (npm ?? python);
}

/** What earns credit, in words, from the engine's own tables and limits. */
export function proofRule(canonical: Canonical, ecosystem: Ecosystem): string {
  switch (canonical.type) {
    case "practice":
      switch (canonical.signalId) {
        case "tests":
          return `At least ${MIN_TEST_FILES} test files with real test cases that check your own code. An empty test folder or a test tool alone doesn't count`;
        case "ci":
          return `A workflow in ${code(".github/workflows/")} with a plain ${code(ecosystem === "python" ? "run: pytest" : "run: npm test")} step (no custom step name) that passed on the default branch in the last ${CI_FRESH_DAYS} days`;
        case "type-safety":
          return "A `tsconfig.json`, `mypy.ini` or `pyrightconfig.json` at the root, or at least 30% TypeScript";
        case "containers":
          return "A `Dockerfile` or `docker-compose.yml` at the root";
        case "readme-depth":
          return `A README with at least ${SCORING_CONFIG.thresholds.readmeChars} characters of text, ${SCORING_CONFIG.thresholds.docsHeadings} headings, and a setup or usage section or a code example`;
        case "live-demo":
          return "A live URL in the repository's website field (Settings → About) that responds when DevPulse opens it";
        default:
          return `${canonical.name} in a public repository`;
      }
    case "language":
      return `${canonical.name} reaches ${LANGUAGE_DEMONSTRATED_SHARE}% of your public code`;
    case "technology":
    case "group": {
      const name = proofTechnology(canonical, ecosystem);
      const rule = name ? ruleFor(name) : undefined;
      if (!rule || !detectable(rule)) return "Not detectable from repository structure";
      const options = [packageRule(rule, ecosystem), rule.files?.length ? `${rule.files.slice(0, 2).map(code).join(" or ")} at the repo root` : null].filter(Boolean);
      if (options.length === 0) options.push("A GitHub Actions step that uses it");
      const prefix = canonical.type === "group" ? `Any of ${listPhrase(canonical.members.slice(0, 4))}; for ${name}: ` : "";
      return `${prefix}${options.join(", or ")}`;
    }
    default:
      return "Not detectable from repository structure";
  }
}

/** Whether the engine has any way to find this technology in code. Some rules only have README names. */
function detectable(rule: TechRule): boolean {
  return Boolean(rule.npm?.length || rule.python?.length || rule.files?.length || rule.workflow?.length);
}

/** Whether a requirement can become a milestone: something the engine can detect. */
function plannable(canonical: Canonical): boolean {
  if (canonical.type === "technology") return detectable(ruleFor(canonical.name) ?? ({} as TechRule));
  if (canonical.type === "group") return canonical.members.some((name) => detectable(ruleFor(name) ?? ({} as TechRule)));
  return canonical.type === "language" || (canonical.type === "practice" && canonical.signalId !== "git");
}

/** What to plan for: the requirement itself, or for "X or Y" the first alternative that can be detected. */
function planFor(requirement: JobRequirement): Canonical {
  const options = (alternativesOf(requirement) ?? [requirement]).map(canonicalizeRequirement);
  return options.find(plannable) ?? canonicalizeRequirement(requirement);
}

type Project = Report["projects"][number];

/** Original projects that are mostly the developer's own work. */
function ownProjects(report: Report): Project[] {
  return report.projects.filter(
    (project) =>
      project.classification === "original" &&
      project.name.toLowerCase() !== report.profile.username.toLowerCase() &&
      (project.authoredShare === null || project.authoredShare >= 0.75) &&
      (project.commits ?? 0) >= 3,
  );
}

/** More practical proof first, then the larger project; names break ties. */
const strength = (project: Project) => (project.commits ?? 0) + project.technologies.length * 3;
const byStrength = (a: Project, b: Project) => strength(b) - strength(a) || a.name.localeCompare(b.name);

function projectEcosystems(project: Project, report: Report): Set<Ecosystem> {
  const found = new Set<Ecosystem>();
  for (const name of project.technologies) {
    const rule = ruleFor(name);
    if (rule?.npm && !rule.python) found.add("npm");
    if (rule?.python && !rule.npm) found.add("python");
  }
  const language = report.repositories.find((repo) => repo.name === project.name)?.language;
  if (language === "JavaScript" || language === "TypeScript") found.add("npm");
  if (language === "Python" || language === "Jupyter Notebook") found.add("python");
  return found;
}

/** Tools that do the same job: a project that has one doesn't need another. */
const SAME_JOB = [
  ["Jest", "Vitest", "Mocha"],
  ["Cypress", "Playwright"],
  ["Prisma", "Drizzle", "SQLAlchemy"],
];
const SQL_DATABASES = ["PostgreSQL", "MySQL", "SQLite", "Supabase"];
const ORMS = SAME_JOB[2];
const LLM_TOOLS = ["OpenAI", "Gemini", "Anthropic", "LangChain", "Vercel AI SDK"];

/**
 * Whether a project has a real use for a technology. Deliberately strict: when
 * nothing about the project calls for it, the roadmap suggests a project that
 * does, rather than adding a tool to one for show.
 */
export function suitsProject(technology: string, project: Project, report: Report): boolean {
  const rule = ruleFor(technology);
  if (!rule) return false;
  const has = (name: string) => project.technologies.includes(name);
  const hasAny = (names: string[]) => names.some(has);
  const hasCategory = (category: TechRule["category"]) => project.technologies.some((name) => ruleFor(name)?.category === category);
  if (has(technology)) return true;
  if (rule.npm || rule.python) {
    const ecosystems = projectEcosystems(project, report);
    if (!((rule.npm && ecosystems.has("npm")) || (rule.python && ecosystems.has("python")))) return false;
  }
  if (SAME_JOB.some((tools) => tools.includes(technology) && hasAny(tools))) return false;
  switch (rule.category) {
    case "testing":
      return ["Testing Library", "Cypress", "Playwright"].includes(technology) ? hasCategory("frontend") : true;
    case "ai":
      return LLM_TOOLS.includes(technology) ? hasAny(LLM_TOOLS) : project.technologies.some((name) => ruleFor(name)?.category === "ai" && !LLM_TOOLS.includes(name));
    case "database":
      return ORMS.includes(technology) ? hasAny(SQL_DATABASES) : hasCategory("backend") && !hasCategory("database");
    case "frontend":
      return technology === "Tailwind CSS" && hasCategory("frontend");
    case "devops":
      // An orchestrator needs containers to run, and a project a host already runs doesn't need one.
      return technology === "Kubernetes" && has("Docker") && !hasAny(["Vercel", "Netlify"]);
    default:
      return false;
  }
}

/** Fix my profile's ready-made changes to a repo for these practices. */
function readyFixes(report: Report, repo: string, practices: string[]): FixKind[] {
  const kinds = new Set(practices.map((practice) => FIX_FOR_PRACTICE[practice]));
  return (report.fixPlan?.steps ?? []).filter((step) => step.repo === repo && kinds.has(step.kind)).map((step) => step.kind);
}

/**
 * The repo to upgrade: an original, mostly-their-own project. Ones Fix my
 * profile already has changes for come first, so both give the same advice;
 * then ones still missing the practices, then the strongest.
 */
export function upgradeTarget(report: Report, practices: string[], tools: string[] = []): Project | null {
  const candidates = ownProjects(report).filter((project) => tools.every((tool) => suitsProject(tool, project, report)));
  const ready = (project: Project) => readyFixes(report, project.name, practices).length;
  const missing = (project: Project) => practices.filter((practice) => (practice === "tests" ? !project.practices.tests : practice === "ci" ? !project.practices.ci : true)).length;
  return candidates.sort((a, b) => ready(b) - ready(a) || missing(b) - missing(a) || byStrength(a, b))[0] ?? null;
}

const CATEGORY_TITLES: Record<string, { title: (names: string) => string; steps: (names: string) => string[] }> = {
  ai: {
    title: (names) => `Build a small AI tool with ${names}`,
    steps: (names) => [
      `Pick a narrow task you know well (summarize your notes, answer questions about a README) and build it with ${names}.`,
      "Keep the API key in an environment variable and add a `.env.example`.",
      "Write down in the README what it does, one example input and output, and its limits.",
      "Add one test that runs without the network (mock the model call).",
    ],
  },
  devops: {
    title: (names) => `Ship a service with ${names}`,
    steps: (names) => [
      `Pick a small service with a reason to use ${names} (a scheduled job, an API you call yourself) and set it up.`,
      "Commit the configuration files at the repo root so they are visible.",
      "Explain in the README how to run and deploy it.",
    ],
  },
  database: {
    title: (names) => `Store real data with ${names}`,
    steps: (names) => [`Use ${names} for real data in a project that has something to store, with its setup (client, connection, config) committed.`, "Add a seed script or sample data so others can run it.", "Document what is stored and how in the README."],
  },
  frontend: {
    title: (names) => `Build a small interface with ${names}`,
    steps: (names) => [`Build one useful screen with ${names}: a form, a list and an empty state.`, "Deploy it and put the URL in the repo's website field.", "Add a screenshot to the README."],
  },
  backend: {
    title: (names) => `Build an API with ${names}`,
    steps: (names) => [`Build a small API with ${names}: two or three operations with input validation.`, "Add tests for them.", "Document how to call the API in the README."],
  },
  testing: {
    title: (names) => `Test a project with ${names}`,
    steps: (names) => [`Set up ${names} in a project that has no tool for this yet, and cover its core logic.`, "Run the tests in CI."],
  },
};

function categoryOf(canonical: Canonical, ecosystem: Ecosystem): string {
  const name = proofTechnology(canonical, ecosystem);
  return (name && ruleFor(name)?.category) || "backend";
}

interface Target {
  requirement: RoadmapRequirement;
  canonical: Canonical;
  key: string;
}

/** Adds strong evidence for each requirement to a copy of the report, as if the milestones were done. */
export function simulateDone(report: Report, requirements: JobRequirement[], ecosystem: Ecosystem = profileEcosystem(report)): Report {
  const next: Report = {
    ...report,
    technologies: report.technologies.map((technology) => ({ ...technology, repos: [...technology.repos] })),
    languageShare: { ...report.languageShare },
    scoring: { ...report.scoring, categories: report.scoring.categories.map((category) => ({ ...category, signals: category.signals.map((signal) => ({ ...signal, evidence: [...signal.evidence] })) })) },
  };
  const ROADMAP = "(roadmap)";
  for (const requirement of requirements) {
    const canonical = planFor(requirement);
    if (canonical.type === "language") {
      next.languageShare[canonical.name] = Math.max(next.languageShare[canonical.name] ?? 0, LANGUAGE_DEMONSTRATED_SHARE);
    } else if (canonical.type === "practice") {
      const signal = next.scoring.categories.flatMap((category) => category.signals).find((item) => item.id === canonical.signalId);
      if (signal) {
        signal.points = Math.max(signal.points, Math.min(1, signal.maxPoints));
        signal.evidence.push({ repo: ROADMAP, detail: "planned" });
      }
    } else {
      const name = proofTechnology(canonical, ecosystem);
      const rule = name ? ruleFor(name) : undefined;
      if (!name || !rule) continue;
      const existing = next.technologies.find((technology) => technology.name.toLowerCase() === name.toLowerCase());
      if (existing) {
        existing.strength = "strong";
        existing.repos.push(ROADMAP);
      } else {
        next.technologies.push({ name, category: rule.category, strength: "strong", repos: [ROADMAP] });
      }
    }
  }
  return next;
}

function backedFit(requirements: RoadmapRequirement[], report: Report, listed: (requirement: RoadmapRequirement) => boolean): number | null {
  const assessable = requirements.map((requirement) => ({ requirement, match: matchOne(requirement, report) })).filter(({ match }) => match.status !== "not-assessable");
  const total = assessable.reduce((sum, { requirement }) => sum + WEIGHT[requirement.importance], 0);
  if (total === 0) return null;
  const earned = assessable.filter(({ requirement, match }) => match.status === "demonstrated" && listed(requirement)).reduce((sum, { requirement }) => sum + WEIGHT[requirement.importance], 0);
  return Math.round((earned / total) * 100);
}

/** Marks which requirements a new roadmap should plan for: missing from the code now, and detectable. */
export function markTargets(requirements: Array<JobRequirement & { onResume: boolean }>, report: Report): RoadmapRequirement[] {
  return requirements.map((requirement) => {
    const canonical = planFor(requirement);
    const status = matchOne(requirement, report).status;
    return { ...requirement, target: plannable(canonical) && (status === "no-evidence" || status === "mentioned") };
  });
}

/** Code in the language, just not enough of it yet. For technologies a mention is only a mention. */
function startedInCode(requirement: JobRequirement, report: Report): boolean {
  return (alternativesOf(requirement) ?? [requirement]).map(canonicalizeRequirement).some((canonical) => canonical.type === "language" && (report.languageShare[canonical.name] ?? 0) > 0);
}

export function buildRoadmap(requirements: RoadmapRequirement[], report: Report, { fromResume = false }: { fromResume?: boolean } = {}): Roadmap {
  const ecosystem = profileEcosystem(report);
  const seen = new Set<string>();
  const targets: Target[] = [];
  for (const requirement of requirements) {
    if (!requirement.target) continue;
    const canonical = planFor(requirement);
    const key = requirementKey(requirement);
    if (!plannable(canonical) || seen.has(key)) continue;
    seen.add(key);
    targets.push({ requirement, canonical, key });
  }

  const item = (target: Target, world: Ecosystem = ecosystem): MilestoneItem => {
    const match = matchOne(target.requirement, report);
    const via = proofTechnology(target.canonical, ecosystem) ?? ("name" in target.canonical ? target.canonical.name : target.requirement.name);
    return {
      name: target.requirement.name,
      importance: target.requirement.importance,
      key: target.key,
      via,
      rule: proofRule(target.canonical, world),
      onResume: target.requirement.onResume,
      status: match.status,
      started: match.status === "mentioned" && startedInCode(target.requirement, report),
      repos: match.repos.filter((repo) => repo !== "(roadmap)"),
    };
  };

  // Bucket targets: upgrades to one existing repo, "prove it" for resume claims, new projects per category, one per language.
  const upgrades: Target[] = [];
  const upgradeTools: string[] = [];
  const prove: Target[] = [];
  const builds = new Map<string, Target[]>();
  const languages: Target[] = [];
  for (const target of targets) {
    const { canonical } = target;
    const tech = proofTechnology(canonical, ecosystem);
    const testingTool = tech !== null && ruleFor(tech)?.category === "testing";
    // A testing tool joins the upgrade only while one project has a use for all of them.
    const joins = testingTool && upgradeTarget(report, [], [...upgradeTools, tech]) !== null;
    if (joins) upgradeTools.push(tech);
    if (joins || (canonical.type === "practice" && UPGRADE_PRACTICES.has(canonical.signalId))) upgrades.push(target);
    else if (canonical.type === "language") languages.push(target);
    else if (target.requirement.onResume) prove.push(target);
    else {
      const category = categoryOf(canonical, ecosystem);
      builds.set(category, [...(builds.get(category) ?? []), target]);
    }
  }

  const drafts: Array<Omit<Milestone, "status" | "fitAfter">> = [];
  const repoRef = (project: Report["projects"][number] | null) => (project ? { repo: project.name, url: project.url } : null);
  const names = (list: Target[], ofItems: MilestoneItem[]) => listPhrase(ofItems.map((entry) => entry.via)) || listPhrase(list.map((target) => target.requirement.name));

  // Resume claims go into a project that has a use for them; the rest need a project of their own.
  const proveIn = new Map<string, { project: Project | null; category: string; list: Target[] }>();
  for (const target of prove) {
    const tech = proofTechnology(target.canonical, ecosystem);
    const suited = tech ? ownProjects(report).filter((project) => suitsProject(tech, project, report)) : [];
    const already = (project: Project) => Number(tech !== null && project.technologies.includes(tech));
    const project = suited.sort((a, b) => already(b) - already(a) || byStrength(a, b))[0] ?? null;
    const category = categoryOf(target.canonical, ecosystem);
    const group = project ? `repo:${project.name}` : `new:${category}`;
    const entry = proveIn.get(group) ?? { project, category, list: [] };
    entry.list.push(target);
    proveIn.set(group, entry);
  }
  for (const { project, category, list } of proveIn.values()) {
    const items = list.map((target) => item(target));
    const what = names(list, items);
    const it = list.length > 1 ? "them" : "it";
    drafts.push({
      id: `prove:${list.map((target) => target.key).sort().join(",")}`,
      kind: "prove",
      title: `Back up your resume: ${what}`,
      effort: project ? (list.length > 2 ? "M" : "S") : list.length > 2 ? "L" : "M",
      where: repoRef(project),
      steps: project
        ? [
            `Your resume lists ${what}, but no public code shows ${it}. Use ${it} for real in ${project.name}, not just in the README.`,
            "Commit the code that uses it, with its dependency or configuration file (see “How DevPulse checks it”).",
            "Add a short README section on what it does in this project.",
          ]
        : [
            `Your resume lists ${what}, but no public code shows ${it}, and none of your projects clearly calls for ${it}. Don't add ${it} to one just for show.`,
            `Build something small that really needs ${it}, or take ${it} off your resume if you haven't used ${it}.`,
            ...(CATEGORY_TITLES[category] ?? CATEGORY_TITLES.backend).steps(what).slice(1),
          ],
      fixes: [],
      items,
    });
  }

  if (upgrades.length > 0) {
    const practices = upgrades.map((target) => (target.canonical.type === "practice" ? target.canonical.signalId : "tests"));
    const project = upgradeTarget(report, practices, upgradeTools);
    // Speak the project's language: a Python repo runs pytest, whatever the rest of the profile uses.
    const worlds = project ? projectEcosystems(project, report) : new Set<Ecosystem>();
    const world = worlds.size === 1 ? [...worlds][0] : ecosystem;
    const items = upgrades.map((target) => item(target, world));
    const steps: string[] = [];
    // Fix my profile has the exact file or link for these: point there instead of repeating it.
    const fixes = project ? readyFixes(report, project.name, practices) : [];
    if (project && fixes.length > 0) steps.push(`Follow Fix my profile for ${project.name}: ${listPhrase(fixes.map(fixKindLabel))}. It has the exact change to make.`);
    const has = (id: string) => practices.includes(id) && !fixes.includes(FIX_FOR_PRACTICE[id]);
    if (upgradeTools.length > 0) steps.push(`Set up ${listPhrase(upgradeTools)} and use it for the tests.`);
    if (has("tests")) steps.push(`Add at least ${MIN_TEST_FILES} test files for the core logic, in a \`tests/\` folder${upgradeTools.length > 0 ? "" : ` with ${world === "python" ? "pytest" : "Vitest or Jest"}`}.`);
    if (has("ci")) steps.push("Add a GitHub Actions workflow that installs dependencies and runs the tests on every push.");
    if (has("type-safety")) steps.push(world === "python" ? "Add type hints and a `mypy.ini`, and run mypy in CI." : "Add a `tsconfig.json` and move the code to TypeScript (or check JS with `checkJs`).");
    if (has("containers")) steps.push("Add a `Dockerfile` that builds and runs the app, and document `docker build` / `docker run`.");
    if (has("readme-depth")) steps.push("Rewrite the README with Setup, Usage and Architecture sections.");
    if (has("live-demo")) steps.push("Deploy it on a free host and put the URL in the repo's website field.");
    drafts.push({
      id: `upgrade:${upgrades.map((target) => target.key).sort().join(",")}`,
      kind: "upgrade",
      title: project ? `Make ${project.name} production-ready` : "Make your best project production-ready",
      effort: upgrades.length > 1 ? "M" : "S",
      where: repoRef(project),
      steps: steps.length > 0 ? steps : ["Add the missing tooling to your strongest project (see “How DevPulse checks it”)."],
      fixes,
      items,
    });
  }

  for (const [category, list] of [...builds.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const items = list.map((target) => item(target));
    const template = CATEGORY_TITLES[category] ?? CATEGORY_TITLES.backend;
    const what = names(list, items);
    drafts.push({
      id: `build:${list.map((target) => target.key).sort().join(",")}`,
      kind: "build",
      title: template.title(what),
      effort: list.length > 2 ? "L" : "M",
      where: null,
      steps: [...template.steps(what), "Keep it public, with the code under your own name."],
      fixes: [],
      items,
    });
  }

  for (const target of languages) {
    const items = [item(target)];
    const language = "name" in target.canonical ? target.canonical.name : target.requirement.name;
    drafts.push({
      id: `language:${target.key}`,
      kind: "language",
      title: `Write a real project in ${language}`,
      effort: "L",
      where: null,
      steps: [
        `Pick something you have already built in another language and rebuild a small part of it in ${language}; you'll learn the language, not the problem.`,
        "Use its standard tooling (package manager, formatter, test runner) from day one.",
        `Grow it until ${language} is a visible share of your public code.`,
      ],
      fixes: [],
      items,
    });
  }

  // Order: anything required first, then the most job weight per unit of effort.
  const weight = (draft: (typeof drafts)[number]) => draft.items.reduce((sum, entry) => sum + WEIGHT[entry.importance], 0);
  const hasRequired = (draft: (typeof drafts)[number]) => draft.items.some((entry) => entry.importance === "required");
  drafts.sort(
    (a, b) =>
      Number(hasRequired(b)) - Number(hasRequired(a)) ||
      weight(b) / EFFORT_COST[b.effort] - weight(a) / EFFORT_COST[a.effort] ||
      KIND_ORDER[a.kind] - KIND_ORDER[b.kind] ||
      a.id.localeCompare(b.id),
  );

  const plain: JobRequirement[] = requirements.map(({ name, kind, importance }) => ({ name, kind, importance }));
  const done: JobRequirement[] = [];
  const milestones: Milestone[] = drafts.map((draft) => {
    done.push(...draft.items.map((entry) => targets.find((target) => target.key === entry.key)!.requirement));
    const fitAfter = matchJob(plain, simulateDone(report, done, ecosystem)).fitScore;
    const demonstrated = draft.items.filter((entry) => entry.status === "demonstrated").length;
    const started = draft.items.some((entry) => entry.started);
    const status: MilestoneStatus = demonstrated === draft.items.length ? "done" : demonstrated > 0 || started ? "in-progress" : "todo";
    return { ...draft, status, fitAfter };
  });

  const nowMatch = matchJob(plain, report);
  const doneReport = simulateDone(report, done, ecosystem);
  const doneMatch = matchJob(plain, doneReport);
  const planned = new Set(done.map((requirement) => requirementKey(requirement)));
  return {
    milestones,
    now: { fit: nowMatch.fitScore, required: nowMatch.required, backed: fromResume ? backedFit(requirements, report, (requirement) => requirement.onResume) : null },
    // Once done, what you built goes on the resume too.
    done: {
      fit: doneMatch.fitScore,
      required: doneMatch.required,
      backed: fromResume ? backedFit(requirements, doneReport, (requirement) => requirement.onResume || planned.has(requirementKey(requirement))) : null,
    },
    completed: milestones.filter((milestone) => milestone.status === "done").length,
  };
}

const STATUS_BOX: Record<MilestoneStatus, string> = { done: "[x]", "in-progress": "[~]", todo: "[ ]" };

/** The roadmap as a Markdown checklist. */
export function roadmapMarkdown(title: string, username: string, roadmap: Roadmap): string {
  const percent = (value: number | null) => (value === null ? "n/a" : `${value}%`);
  const lines = [`# ${title}`, "", `For @${username}. GitHub fit ${percent(roadmap.now.fit)} now, ${percent(roadmap.done.fit)} when done.`, ""];
  roadmap.milestones.forEach((milestone, index) => {
    lines.push(`## ${STATUS_BOX[milestone.status]} ${index + 1}. ${milestone.title} (${milestone.effort})`);
    if (milestone.where) lines.push(`Where: ${milestone.where.repo}`);
    for (const step of milestone.steps) lines.push(`- ${step}`);
    lines.push("", "How DevPulse checks it:");
    for (const entry of milestone.items) lines.push(`- ${entry.name}${entry.via !== entry.name ? ` (via ${entry.via})` : ""}: ${entry.rule}`);
    lines.push("");
  });
  return lines.join("\n").trimEnd();
}
