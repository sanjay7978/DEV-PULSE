import { SCORING_CONFIG, toward } from "./config";
import type { RepoFacts } from "./facts";
import { categoryLabel } from "./technology";
import type {
  CategoryScore,
  ContributionDay,
  DetectedTechnology,
  Evidence,
  RepoAssessment,
  ScoreCategoryId,
  Signal,
  TechCategory,
} from "./types";

/**
 * Developer Intelligence Score: five capped categories summing to 100.
 *
 * Design rules that make it hard to game:
 * - Signals come from structure (manifests, file listings, GitHub metadata,
 *   the contribution calendar), never from keywords in README prose.
 * - Each repo's contribution is multiplied by its weight (see classify.ts),
 *   so forks, empty repos, and tutorial clones add little or nothing.
 * - Count-based signals follow a diminishing curve toward targets in
 *   config.ts (full points at 1.5× the target), so mass-producing repos
 *   has diminishing returns.
 */

export const CATEGORY_MAX: Record<ScoreCategoryId, number> = {
  repositoryQuality: 30,
  projectComplexity: 25,
  skillDiversity: 20,
  activity: 15,
  engineeringPractices: 10,
};

const CATEGORY_LABELS: Record<ScoreCategoryId, string> = {
  repositoryQuality: "Repository quality",
  projectComplexity: "Project complexity",
  skillDiversity: "Skill diversity",
  activity: "Activity",
  engineeringPractices: "Engineering practices",
};

const DAY_MS = 86_400_000;
const { thresholds: LIMIT } = SCORING_CONFIG;
const PROFILE = "(profile)";

const round1 = (value: number) => Math.round(value * 10) / 10;

export interface ScoringContext {
  facts: RepoFacts[];
  assessments: Map<string, RepoAssessment>;
  technologies: DetectedTechnology[];
  techByCategory: Record<TechCategory, string[]>;
  contributions: ContributionDay[] | null;
  now: Date;
}

interface WeightedRepo {
  facts: RepoFacts;
  weight: number;
}

function signal(id: string, label: string, maxPoints: number, fraction: number, evidence: Evidence[]): Signal {
  return { id, label, maxPoints, points: round1(maxPoints * fraction), evidence };
}

/**
 * Sum of repo weights, where all discounted repos (weight < 1) together count
 * as at most one full repo. Otherwise ten tutorial clones at 0.3 would add
 * up to three real projects and saturate count-based signals.
 */
export const DISCOUNTED_REPOS_CAP = 1;

function weightedSum(repos: WeightedRepo[], value: (repo: WeightedRepo) => number = () => 1): number {
  let full = 0;
  let discounted = 0;
  for (const repo of repos) {
    if (repo.weight >= 1) full += value(repo);
    else discounted += repo.weight * value(repo);
  }
  return full + Math.min(DISCOUNTED_REPOS_CAP, discounted);
}

function category(id: ScoreCategoryId, signals: Signal[]): CategoryScore {
  const max = CATEGORY_MAX[id];
  const total = signals.reduce((sum, item) => sum + item.points, 0);
  return { id, label: CATEGORY_LABELS[id], max, score: Math.min(max, Math.round(total)), signals };
}

function evidenceFor(repos: WeightedRepo[], detail: (repo: WeightedRepo) => string): Evidence[] {
  return repos.map((repo) => ({ repo: repo.facts.repo.name, detail: detail(repo) }));
}

function weightNote(repo: WeightedRepo): string {
  return repo.weight < 1 ? ` (counted at ${Math.round(repo.weight * 100)}%)` : "";
}

function repositoryQuality(counted: WeightedRepo[]): CategoryScore {
  const withFiles = counted.filter((repo) => repo.facts.repo.files !== null);
  const readmes = withFiles.filter(
    (repo) => repo.facts.readme && repo.facts.readme.contentLength >= LIMIT.readmeChars && !repo.facts.readme.isBoilerplate,
  );
  const coverage = weightedSum(withFiles) > 0 ? weightedSum(readmes) / weightedSum(withFiles) : 0;

  const deep = readmes.filter(
    (repo) => (repo.facts.readme?.headingCount ?? 0) >= LIMIT.docsHeadings && (repo.facts.readme?.hasSetupSection || repo.facts.readme?.hasCodeBlock),
  );
  const demos = counted.filter((repo) => /^https?:\/\/\S+\.\S+/.test(repo.facts.repo.homepageUrl ?? ""));
  const licensed = counted.filter((repo) => repo.facts.repo.license !== null);
  const described = counted.filter(
    (repo) => (repo.facts.repo.description?.trim().length ?? 0) >= LIMIT.describedChars && repo.facts.repo.topics.length > 0,
  );

  return category("repositoryQuality", [
    signal(
      "readme-coverage",
      "Substantive READMEs",
      10,
      coverage * toward(weightedSum(readmes), "readmes"),
      evidenceFor(readmes, (repo) => `README with ~${repo.facts.readme?.contentLength.toLocaleString("en-US")} characters of content${weightNote(repo)}`),
    ),
    signal(
      "readme-depth",
      "Structured docs with setup/usage",
      6,
      toward(weightedSum(deep), "docs"),
      evidenceFor(deep, (repo) => `${repo.facts.readme?.headingCount} sections, ${repo.facts.readme?.hasSetupSection ? "setup/usage instructions" : "code examples"}${weightNote(repo)}`),
    ),
    signal(
      "live-demo",
      "Deployed demos",
      5,
      toward(weightedSum(demos), "demos"),
      evidenceFor(demos, (repo) => `Homepage: ${repo.facts.repo.homepageUrl}${weightNote(repo)}`),
    ),
    signal(
      "license",
      "Licensed projects",
      4,
      toward(weightedSum(licensed), "licenses"),
      evidenceFor(licensed, (repo) => `${repo.facts.repo.license} license${weightNote(repo)}`),
    ),
    signal(
      "metadata",
      "Descriptions and topics",
      5,
      toward(weightedSum(described), "metadata"),
      evidenceFor(described, (repo) => `Description and ${repo.facts.repo.topics.length} topic(s)${weightNote(repo)}`),
    ),
  ]);
}

const COMPLEXITY_CAPABILITIES = ["auth", "database", "realtime", "payments", "ai", "api", "queue", "cloud"] as const;

function projectComplexity(counted: WeightedRepo[]): CategoryScore {
  const capabilitiesOf = (repo: WeightedRepo) =>
    COMPLEXITY_CAPABILITIES.filter((capability) => repo.facts.capabilities.has(capability));

  const layered = counted.filter((repo) => capabilitiesOf(repo).length >= 2);
  const layeredValue = weightedSum(layered, (repo) => (capabilitiesOf(repo).length >= 3 ? 1 : 0.5));

  const breadth = new Map<string, string[]>();
  for (const repo of counted.filter((item) => item.weight >= LIMIT.breadthMinWeight)) {
    for (const capability of capabilitiesOf(repo)) {
      breadth.set(capability, [...(breadth.get(capability) ?? []), repo.facts.repo.name]);
    }
  }

  const substantial = counted.filter((repo) => repo.facts.codeBytes >= LIMIT.substantialCodeBytes);

  return category("projectComplexity", [
    signal(
      "multi-layer",
      "Multi-layer applications",
      12,
      toward(layeredValue, "multiLayer"),
      evidenceFor(layered, (repo) => `Combines ${capabilitiesOf(repo).join(", ")} (from dependencies)${weightNote(repo)}`),
    ),
    signal(
      "integration-breadth",
      "Breadth of integrations",
      8,
      toward(breadth.size, "integrationBreadth"),
      [...breadth.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([capability, repos]) => ({ repo: repos.sort()[0], detail: `${capability}${repos.length > 1 ? ` (+${repos.length - 1} more repos)` : ""}` })),
    ),
    signal(
      "substantial-code",
      "Substantial codebases",
      5,
      toward(weightedSum(substantial), "substantialCode"),
      evidenceFor(substantial, (repo) => `~${Math.round(repo.facts.codeBytes / 1_000)} KB of source code${weightNote(repo)}`),
    ),
  ]);
}

function skillDiversity(technologies: DetectedTechnology[], techByCategory: Record<TechCategory, string[]>): CategoryScore {
  const covered = (Object.entries(techByCategory) as Array<[TechCategory, string[]]>).filter(([, names]) => names.length > 0);
  const strong = technologies.filter((technology) => technology.strength === "strong");

  return category("skillDiversity", [
    signal(
      "categories",
      "Engineering areas covered",
      12,
      Math.min(1, covered.length / SCORING_CONFIG.engineeringAreas),
      covered.map(([key, names]) => ({ repo: PROFILE, detail: `${categoryLabel(key)}: ${names.join(", ")}` })),
    ),
    signal(
      "technologies",
      "Distinct technologies (code-backed)",
      8,
      toward(strong.length, "technologies"),
      strong.map((technology) => ({
        repo: technology.evidence[0]?.repo ?? PROFILE,
        detail: `${technology.name} — ${technology.evidence.length} repo(s)`,
      })),
    ),
  ]);
}

function activity(counted: WeightedRepo[], contributions: ContributionDay[] | null, now: Date, authorshipReliable: boolean): CategoryScore {
  const signals: Signal[] = [];

  if (contributions && contributions.length > 0) {
    const cutoff = now.getTime() - 365 * DAY_MS;
    const active = contributions.filter((day) => day.count > 0 && Date.parse(day.date) >= cutoff);
    const weeks = new Set(active.map((day) => Math.floor((now.getTime() - Date.parse(day.date)) / (7 * DAY_MS))));
    const total = active.reduce((sum, day) => sum + day.count, 0);
    signals.push(
      signal("consistency", "Consistent contributions", 8, toward(weeks.size, "activeWeeks"), [
        { repo: PROFILE, detail: `${weeks.size} of the last 52 weeks with contributions (${total.toLocaleString("en-US")} total)` },
      ]),
    );
    const latest = active.map((day) => Date.parse(day.date)).sort((a, b) => b - a)[0];
    const daysSince = latest === undefined ? Infinity : Math.max(0, Math.floor((now.getTime() - latest) / DAY_MS));
    signals.push(
      signal(
        "recency",
        "Recent activity",
        4,
        daysSince <= 30 ? 1 : daysSince <= 90 ? 0.75 : daysSince <= 180 ? 0.5 : daysSince <= 365 ? 0.25 : 0,
        latest === undefined ? [] : [{ repo: PROFILE, detail: `Last contribution ${daysSince} day(s) ago` }],
      ),
    );
  } else {
    // Fallback when the calendar is unavailable: months with a push in the last year.
    const months = new Set(
      counted
        .map((repo) => repo.facts.repo.pushedAt)
        .filter((date): date is string => date !== null && now.getTime() - Date.parse(date) <= 365 * DAY_MS)
        .map((date) => date.slice(0, 7)),
    );
    signals.push(
      signal("consistency", "Consistent contributions", 8, toward(months.size, "activeMonthsFallback"), [
        { repo: PROFILE, detail: `Pushes in ${months.size} of the last 12 months (contribution calendar unavailable)` },
      ]),
      signal("recency", "Recent activity", 4, months.size > 0 ? 0.5 : 0, []),
    );
  }

  const sustained = counted.filter((repo) => {
    const { authoredCommitCount, commitCount, pushedAt } = repo.facts.repo;
    const commits = authorshipReliable ? authoredCommitCount : commitCount;
    return (commits ?? 0) >= LIMIT.sustainedCommits && pushedAt !== null && now.getTime() - Date.parse(pushedAt) <= 365 * DAY_MS;
  });
  signals.push(
    signal(
      "sustained",
      "Sustained projects",
      3,
      toward(weightedSum(sustained), "sustained"),
      evidenceFor(sustained, (repo) => {
        const commits = authorshipReliable ? repo.facts.repo.authoredCommitCount : repo.facts.repo.commitCount;
        return `${commits} ${authorshipReliable ? "authored " : ""}commits, pushed in the last year${weightNote(repo)}`;
      }),
    ),
  );

  return category("activity", signals);
}

function engineeringPractices(counted: WeightedRepo[]): CategoryScore {
  const tested = counted.filter((repo) => repo.facts.tests.length > 0);
  const ci = counted.filter((repo) => repo.facts.ci.length > 0);
  const typed = counted.filter((repo) => repo.facts.typeSafety.length > 0);
  const containers = counted.filter((repo) => repo.facts.containers.length > 0);

  return category("engineeringPractices", [
    signal("tests", "Automated tests", 4, toward(weightedSum(tested), "tests"), evidenceFor(tested, (repo) => `${repo.facts.tests.join(", ")}${weightNote(repo)}`)),
    signal("ci", "Continuous integration", 3, toward(weightedSum(ci), "ci"), evidenceFor(ci, (repo) => `Workflows: ${repo.facts.ci.join(", ")}${weightNote(repo)}`)),
    signal("type-safety", "Static typing", 2, toward(weightedSum(typed), "typed"), evidenceFor(typed, (repo) => `${repo.facts.typeSafety.join(", ")}${weightNote(repo)}`)),
    signal("containers", "Containerization", 1, toward(weightedSum(containers), "containers"), evidenceFor(containers, (repo) => `${repo.facts.containers.join(", ")}${weightNote(repo)}`)),
  ]);
}

export function scoreProfile(context: ScoringContext, authorshipReliable: boolean): CategoryScore[] {
  const counted: WeightedRepo[] = context.facts
    .map((facts) => ({ facts, weight: context.assessments.get(facts.repo.name)?.weight ?? 0 }))
    .filter((repo) => repo.weight > 0);

  return [
    repositoryQuality(counted),
    projectComplexity(counted),
    skillDiversity(context.technologies, context.techByCategory),
    activity(counted, context.contributions, context.now, authorshipReliable),
    engineeringPractices(counted),
  ];
}
