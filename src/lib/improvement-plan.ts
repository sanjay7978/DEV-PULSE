import type { AnalysisResult } from "@/lib/schemas";

/**
 * "Next steps" for a profile, derived from the score signals that still have
 * headroom. Pure and client-safe. Every suggestion is real engineering work
 * (tests, CI, docs, deployments) that the engine detects from structure, so
 * following it improves the projects, not just the number.
 */

export interface ImprovementAction {
  signalId: string;
  category: string;
  title: string;
  detail: string;
  /** Upper bound on points gained; signals saturate, so this is "up to". */
  gain: number;
  /** Counted original repos the action applies to, best first. */
  repos: string[];
}

const MAX_ACTIONS = 5;
const MAX_TARGET_REPOS = 3;
const MIN_GAIN = 0.5;

const CAPABILITIES = ["auth", "database", "api", "realtime", "payments", "ai", "queue", "cloud"] as const;
const AREA_LABELS: Record<keyof AnalysisResult["techByCategory"], string> = {
  frontend: "frontend",
  backend: "backend",
  database: "databases",
  devops: "DevOps",
  ai: "AI/ML",
  testing: "testing",
};

type Template = (context: { missingRepos: string[]; result: AnalysisResult; evidenceDetails: string[] }) => {
  title: string;
  detail: string;
  /** Whether to attach target repos (repos that lack the signal). */
  targetRepos?: boolean;
} | null;

function list(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

const TEMPLATES: Record<string, Template> = {
  "readme-coverage": () => ({
    title: "Write substantive READMEs",
    detail: "Explain what each project does, why you built it, and how it works. Short or default READMEs don't count.",
    targetRepos: true,
  }),
  "readme-depth": () => ({
    title: "Add setup and usage sections",
    detail: "Structured docs with installation steps, usage examples, and an architecture overview show a project someone else could run.",
    targetRepos: true,
  }),
  "live-demo": () => ({
    title: "Deploy your best projects and link them",
    detail: "Put the live URL in each repository's website field (repo settings → About). DevPulse requests it: a link that doesn't answer doesn't count. Free hosts like Vercel or Netlify work.",
    targetRepos: true,
  }),
  license: () => ({
    title: "Add a license",
    detail: "An open-source license (MIT or Apache-2.0) makes it clear others may use and learn from the code.",
    targetRepos: true,
  }),
  metadata: () => ({
    title: "Add descriptions and topics",
    detail: "A one-line description and a few topics in each repository's About box make projects scannable.",
    targetRepos: true,
  }),
  "multi-layer": () => ({
    title: "Take one project deep",
    detail: "Either combine several layers (an API with authentication and a database, say, detected from real dependencies), or keep building one codebase in any field: 150 KB of source over 100 of your own commits counts in full.",
  }),
  "integration-breadth": ({ evidenceDetails }) => {
    const covered = new Set(evidenceDetails.map((detail) => detail.split(" ")[0]));
    const missing = CAPABILITIES.filter((capability) => !covered.has(capability));
    if (missing.length === 0) return null;
    return {
      title: "Work with integrations you haven't shown yet",
      detail: `No public project uses ${list(missing.slice(0, 4))} yet. Adding one to a real project broadens your evidence.`,
    };
  },
  "substantial-code": () => ({
    title: "Grow a project into a substantial codebase",
    detail: "Keep developing one project past the prototype stage instead of starting many small ones.",
  }),
  categories: ({ result }) => {
    const missing = (Object.keys(AREA_LABELS) as Array<keyof typeof AREA_LABELS>).filter((area) => result.techByCategory[area].length === 0);
    if (missing.length === 0) return null;
    return {
      title: "Cover more engineering areas",
      detail: `There's no code evidence for ${list(missing.map((area) => AREA_LABELS[area]))}. A project that uses one of these in its dependencies or config counts.`,
    };
  },
  technologies: ({ result }) => {
    const mentioned = result.technologies.filter((technology) => technology.strength === "weak").map((technology) => technology.name);
    return {
      title: "Use technologies in code, not just in READMEs",
      detail:
        mentioned.length > 0
          ? `${list(mentioned.slice(0, 4))} ${mentioned.length === 1 ? "is" : "are"} only mentioned in READMEs or topics. They count once a project actually depends on them.`
          : "Technologies count when a project depends on them (package.json, requirements.txt, config files, CI).",
    };
  },
  consistency: () => ({
    title: "Contribute more consistently",
    detail: "Weeks with contributions over the past year count. Steady small commits beat occasional bursts.",
  }),
  recency: () => ({
    title: "Push recent work",
    detail: "Recent public activity shows you're currently building.",
  }),
  lifespan: () => ({
    title: "Keep a project going for months",
    detail: "A project counts as long-lived when you still committed to it 90+ days before its last push, and after. Return to your best project instead of starting a new one.",
    targetRepos: true,
  }),
  "commit-messages": () => ({
    title: "Write commit messages that describe the change",
    detail: "\"Add stock reservation before checkout\" instead of \"update\" or \"fix\". Messages of three or more words that say what changed count.",
  }),
  maintenance: () => ({
    title: "Tag a release, close your issues",
    detail: "A GitHub release (or a couple of version tags) and closed issues show a project that is maintained, not just uploaded.",
    targetRepos: true,
  }),
  secrets: () => ({
    title: "Remove committed secrets",
    // The repos to fix are the ones in the evidence, not the ones missing from it.
    detail: "Delete the .env file or key from the repo, rotate the key (it is in the history), and add .env to .gitignore. Commit a .env.example with placeholder values instead. The score breakdown names the files.",
  }),
  "external-prs": () => ({
    title: "Get a pull request merged into someone else's project",
    detail: "Fix a bug or a doc in a library you use. A merged PR in a project with real users is the strongest public evidence a student can have.",
  }),
  reach: () => ({
    title: "Share your work",
    detail: "Stars and forks from other people show your projects are useful to someone. Post a demo where your audience is.",
  }),
  stretch: () => ({
    title: "Build a streak of active weeks",
    detail: "The longest run of consecutive weeks with contributions counts. A small commit every week keeps it going.",
  }),
  tests: () => ({
    title: "Add automated tests",
    detail: "Test files with real test cases (it/test, def test_, assert), about one for every four source files. An empty test folder or a single sample test doesn't count.",
    targetRepos: true,
  }),
  ci: () => ({
    title: "Add a CI workflow",
    detail: "A GitHub Actions workflow that runs your tests, linter, or build on every push, and passes. Only a passing run on the default branch in the last 90 days counts.",
    targetRepos: true,
  }),
  "type-safety": () => ({
    title: "Use static typing",
    detail: "TypeScript for JavaScript projects, or type hints checked by mypy for Python.",
    targetRepos: true,
  }),
  containers: () => ({
    title: "Containerize a project",
    detail: "A Dockerfile (or compose file) that builds and runs the app.",
    targetRepos: true,
  }),
};

const round1 = (value: number) => Math.round(value * 10) / 10;

export function improvementPlan(result: AnalysisResult): ImprovementAction[] {
  const candidates = result.repositories.filter((repo) => repo.classification === "original" && repo.weight >= 0.5).map((repo) => repo.name);

  if (candidates.length === 0) {
    return [
      {
        signalId: "original-work",
        category: "Repository quality",
        title: "Publish an original project",
        detail: "Forks, empty repositories, and tutorial clones count for little. One project you designed and built yourself is the biggest step up.",
        gain: round1(100 - result.score),
        repos: [],
      },
    ];
  }

  const actions: ImprovementAction[] = [];
  for (const category of result.scoring.categories) {
    for (const signal of category.signals) {
      const gain = round1(signal.maxPoints - signal.points);
      const template = TEMPLATES[signal.id];
      if (gain < MIN_GAIN || !template) continue;

      const covered = new Set(signal.evidence.map((item) => item.repo.toLowerCase()));
      const missingRepos = candidates.filter((name) => !covered.has(name.toLowerCase()));
      const built = template({ missingRepos, result, evidenceDetails: signal.evidence.map((item) => item.detail) });
      if (!built) continue;
      // A per-repo action with no repo left to apply it to isn't actionable.
      if (built.targetRepos && missingRepos.length === 0) continue;

      actions.push({
        signalId: signal.id,
        category: category.label,
        title: built.title,
        detail: built.detail,
        gain,
        repos: built.targetRepos ? missingRepos.slice(0, MAX_TARGET_REPOS) : [],
      });
    }
  }

  return actions.sort((a, b) => b.gain - a.gain || a.title.localeCompare(b.title)).slice(0, MAX_ACTIONS);
}
