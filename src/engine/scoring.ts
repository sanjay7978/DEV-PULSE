import { SCORING_CONFIG, type ScoringTarget, toward } from "./config";
import { isBotLogin } from "./classify";
import { ciProof } from "./evidence";
import { LIFESPAN_DAYS } from "./config";
import type { RepoFacts } from "./facts";
import { FIELD_LABELS, type FieldId } from "./fields";
import { categoryLabel } from "./technology";
import type {
  CategoryScore,
  ContributionDay,
  DetectedTechnology,
  Evidence,
  MergedPullRequest,
  RepoAssessment,
  ScoreCategoryId,
  Signal,
  TechCategory,
} from "./types";

/**
 * Developer Intelligence Score: six capped categories summing to 100.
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

const POINTS = SCORING_CONFIG.points;

/** Each category's maximum: the sum of its signals' points in SCORING_CONFIG. */
export const CATEGORY_MAX = Object.fromEntries(
  (Object.keys(POINTS) as ScoreCategoryId[]).map((id) => [id, Object.values(POINTS[id] as Record<string, number>).reduce((sum, value) => sum + value, 0)]),
) as Record<ScoreCategoryId, number>;

const CATEGORY_LABELS: Record<ScoreCategoryId, string> = {
  repositoryQuality: "Repository quality",
  projectComplexity: "Project complexity",
  skillDiversity: "Skill diversity",
  activity: "Activity",
  engineeringPractices: "Engineering practices",
  collaboration: "Collaboration",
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
  login: string;
  authorshipReliable: boolean;
  /** Absent or null when GitHub didn't return them. */
  mergedPullRequests?: MergedPullRequest[] | null;
}

interface WeightedRepo {
  facts: RepoFacts;
  weight: number;
}

function signal(id: string, label: string, maxPoints: number, fraction: number, evidence: Evidence[], notes: Evidence[] = []): Signal {
  return { id, label, maxPoints, points: round1(maxPoints * fraction), evidence, ...(notes.length > 0 ? { notes } : {}) };
}

/** A homepage that answered counts fully, a dead one not at all, an unchecked one at half. */
function demoValue(repo: WeightedRepo): number {
  const check = repo.facts.repo.homepageCheck;
  if (check === undefined || check === null) return 0.5;
  return check.ok ? 1 : 0;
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
  return { id, label: CATEGORY_LABELS[id], max, score: Math.max(0, Math.min(max, Math.round(total))), signals };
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
  const withHomepage = counted.filter((repo) => /^https?:\/\/\S+\.\S+/.test(repo.facts.repo.homepageUrl ?? ""));
  const demos = withHomepage.filter((repo) => demoValue(repo) > 0);
  const deadDemos = withHomepage.filter((repo) => demoValue(repo) === 0);
  const licensed = counted.filter((repo) => repo.facts.repo.license !== null);
  const described = counted.filter(
    (repo) => (repo.facts.repo.description?.trim().length ?? 0) >= LIMIT.describedChars && repo.facts.repo.topics.length > 0,
  );

  return category("repositoryQuality", [
    signal(
      "readme-coverage",
      "Substantive READMEs",
      POINTS.repositoryQuality["readme-coverage"],
      coverage * toward(weightedSum(readmes), "readmes"),
      evidenceFor(readmes, (repo) => `README with ~${repo.facts.readme?.contentLength.toLocaleString("en-US")} characters of content${weightNote(repo)}`),
    ),
    signal(
      "readme-depth",
      "Structured docs with setup/usage",
      POINTS.repositoryQuality["readme-depth"],
      toward(weightedSum(deep), "docs"),
      evidenceFor(deep, (repo) => `${repo.facts.readme?.headingCount} sections, ${repo.facts.readme?.hasSetupSection ? "setup/usage instructions" : "code examples"}${weightNote(repo)}`),
    ),
    signal(
      "live-demo",
      "Deployed demos",
      POINTS.repositoryQuality["live-demo"],
      toward(weightedSum(demos, demoValue), "demos"),
      evidenceFor(demos, (repo) => {
        const check = repo.facts.repo.homepageCheck;
        const status = check ? `answered ${check.reason}` : "not checked, counted at half";
        return `Homepage ${repo.facts.repo.homepageUrl} ${status}${weightNote(repo)}`;
      }),
      evidenceFor(deadDemos, (repo) => `Homepage ${repo.facts.repo.homepageUrl} did not answer: ${repo.facts.repo.homepageCheck?.reason ?? "no response"}`),
    ),
    signal(
      "license",
      "Licensed projects",
      POINTS.repositoryQuality.license,
      toward(weightedSum(licensed), "licenses"),
      evidenceFor(licensed, (repo) => `${repo.facts.repo.license} license${weightNote(repo)}`),
    ),
    signal(
      "metadata",
      "Descriptions and topics",
      POINTS.repositoryQuality.metadata,
      toward(weightedSum(described), "metadata"),
      evidenceFor(described, (repo) => `Description and ${repo.facts.repo.topics.length} topic(s)${weightNote(repo)}`),
    ),
  ]);
}

const COMPLEXITY_CAPABILITIES = ["auth", "database", "realtime", "payments", "ai", "api", "queue", "cloud"] as const;

/**
 * A large codebase the owner built commit by commit, whatever it does: an
 * editor or a compiler has no database or auth layer to detect. Size alone
 * isn't enough, since code can be pasted in.
 */
function depthValue({ facts }: WeightedRepo): number {
  const commits = facts.repo.authoredCommitCount ?? 0;
  if (facts.codeBytes >= LIMIT.deepCodeBytes && commits >= LIMIT.deepCommits) return 1;
  return facts.codeBytes >= LIMIT.substantialCodeBytes && commits >= LIMIT.halfDeepCommits ? 0.5 : 0;
}

/** Field → what proves it and in which repos, over repos counted at half or more. */
function fieldsShown(counted: WeightedRepo[]): Map<FieldId, Array<{ repo: string; detail: string }>> {
  const shown = new Map<FieldId, Array<{ repo: string; detail: string }>>();
  for (const { facts, weight } of counted) {
    if (weight < LIMIT.breadthMinWeight) continue;
    for (const [field, detail] of facts.fields) shown.set(field, [...(shown.get(field) ?? []), { repo: facts.repo.name, detail }]);
  }
  return shown;
}

function projectComplexity(counted: WeightedRepo[]): CategoryScore {
  const capabilitiesOf = (repo: WeightedRepo) =>
    COMPLEXITY_CAPABILITIES.filter((capability) => repo.facts.capabilities.has(capability));

  const layerValue = (repo: WeightedRepo) => (capabilitiesOf(repo).length >= 3 ? 1 : capabilitiesOf(repo).length === 2 ? 0.5 : 0);
  const complexValue = (repo: WeightedRepo) => Math.max(layerValue(repo), depthValue(repo));
  const complex = counted.filter((repo) => complexValue(repo) > 0);

  const breadth = new Map<string, string[]>();
  for (const repo of counted.filter((item) => item.weight >= LIMIT.breadthMinWeight)) {
    for (const capability of capabilitiesOf(repo)) {
      breadth.set(capability, [...(breadth.get(capability) ?? []), repo.facts.repo.name]);
    }
  }
  for (const [field, repos] of fieldsShown(counted)) breadth.set(FIELD_LABELS[field], repos.map(({ repo }) => repo));

  const substantial = counted.filter((repo) => repo.facts.codeBytes >= LIMIT.substantialCodeBytes);

  return category("projectComplexity", [
    signal(
      "multi-layer",
      "Multi-layer apps and deep codebases",
      POINTS.projectComplexity["multi-layer"],
      toward(weightedSum(complex, complexValue), "multiLayer"),
      evidenceFor(complex, (repo) =>
        layerValue(repo) >= depthValue(repo)
          ? `Combines ${capabilitiesOf(repo).join(", ")} (from dependencies)${weightNote(repo)}`
          : `~${Math.round(repo.facts.codeBytes / 1_000)} KB of source built over ${repo.facts.repo.authoredCommitCount} of your commits${weightNote(repo)}`,
      ),
    ),
    signal(
      "integration-breadth",
      "Breadth of integrations and fields",
      POINTS.projectComplexity["integration-breadth"],
      bounded(breadth.size, "integrationBreadth", COMPLEXITY_CAPABILITIES.length),
      [...breadth.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([capability, repos]) => ({ repo: repos.sort()[0], detail: `${capability}${repos.length > 1 ? ` (+${repos.length - 1} more repos)` : ""}` })),
    ),
    signal(
      "substantial-code",
      "Substantial codebases",
      POINTS.projectComplexity["substantial-code"],
      toward(weightedSum(substantial), "substantialCode"),
      evidenceFor(substantial, (repo) => `~${Math.round(repo.facts.codeBytes / 1_000)} KB of source code${weightNote(repo)}`),
    ),
  ]);
}

function skillDiversity(counted: WeightedRepo[], technologies: DetectedTechnology[], techByCategory: Record<TechCategory, string[]>): CategoryScore {
  const covered = (Object.entries(techByCategory) as Array<[TechCategory, string[]]>).filter(([, names]) => names.length > 0);
  const strong = technologies.filter((technology) => technology.strength === "strong");
  const fields = [...fieldsShown(counted)];

  return category("skillDiversity", [
    signal(
      "categories",
      "Engineering areas covered",
      POINTS.skillDiversity.categories,
      Math.min(1, (covered.length + fields.length) / SCORING_CONFIG.engineeringAreas),
      [
        ...covered.map(([key, names]) => ({ repo: PROFILE, detail: `${categoryLabel(key)}: ${names.join(", ")}` })),
        ...fields.map(([field, repos]) => ({ repo: PROFILE, detail: `${FIELD_LABELS[field]}: ${repos[0].detail} in ${repos[0].repo}${repos.length > 1 ? ` (+${repos.length - 1} more repos)` : ""}` })),
      ],
    ),
    signal(
      "technologies",
      "Distinct technologies (code-backed)",
      POINTS.skillDiversity.technologies,
      toward(strong.length, "technologies"),
      strong.map((technology) => ({
        repo: technology.evidence[0]?.repo ?? PROFILE,
        detail: `${technology.name} — ${technology.evidence.length} repo(s)`,
      })),
      counted.flatMap((repo) =>
        [...repo.facts.unusedDependencies, ...repo.facts.unverifiedDependencies].sort(([a], [b]) => a.localeCompare(b)).map(([name, reason]) => ({ repo: repo.facts.repo.name, detail: `${name}: ${reason}` })),
      ),
    ),
  ]);
}

/** Longest run of consecutive indices in a set (weeks or months, newest = 0). */
/** A year has at most 52 full weeks in the window (a partial 53rd can appear). */
const WEEKS_IN_YEAR = 52;

/**
 * `toward` for a count that can't exceed `max` (weeks in a year, months, the
 * eight capabilities): reaching the maximum earns full points even when
 * 1.5× the target is out of reach, so 100 stays attainable.
 */
function bounded(value: number, target: ScoringTarget, max: number): number {
  return Math.min(1, toward(value, target) / toward(max, target));
}

function longestRun(indices: Set<number>): number {
  let best = 0;
  for (const index of indices) {
    if (indices.has(index - 1)) continue;
    let length = 1;
    while (indices.has(index + length)) length += 1;
    best = Math.max(best, length);
  }
  return best;
}

function activity(counted: WeightedRepo[], contributions: ContributionDay[] | null, now: Date, authorshipReliable: boolean, login: string): CategoryScore {
  const signals: Signal[] = [];

  if (contributions && contributions.length > 0) {
    const cutoff = now.getTime() - 365 * DAY_MS;
    const active = contributions.filter((day) => day.count > 0 && Date.parse(day.date) >= cutoff);
    const weeks = new Set(active.map((day) => Math.floor((now.getTime() - Date.parse(day.date)) / (7 * DAY_MS))));
    const total = active.reduce((sum, day) => sum + day.count, 0);
    const stretch = longestRun(weeks);
    signals.push(
      signal("consistency", "Consistent contributions", POINTS.activity.consistency, bounded(weeks.size, "activeWeeks", WEEKS_IN_YEAR), [
        { repo: PROFILE, detail: `${weeks.size} of the last 52 weeks with contributions (${total.toLocaleString("en-US")} total)` },
      ]),
      signal("stretch", "Longest active stretch", POINTS.activity.stretch, toward(stretch, "activeStretch"), stretch > 0 ? [{ repo: PROFILE, detail: `${stretch} week(s) in a row with contributions` }] : []),
    );
    const latest = active.map((day) => Date.parse(day.date)).sort((a, b) => b - a)[0];
    const daysSince = latest === undefined ? Infinity : Math.max(0, Math.floor((now.getTime() - latest) / DAY_MS));
    signals.push(
      signal(
        "recency",
        "Recent activity",
        POINTS.activity.recency,
        daysSince <= 30 ? 1 : daysSince <= 90 ? 0.75 : daysSince <= 180 ? 0.5 : daysSince <= 365 ? 0.25 : 0,
        latest === undefined ? [] : [{ repo: PROFILE, detail: `Last contribution ${daysSince} day(s) ago` }],
      ),
    );
  } else {
    // Fallback when the calendar is unavailable: months with a push in the last year.
    const monthIndex = (date: string) => {
      const then = new Date(date);
      return (now.getUTCFullYear() - then.getUTCFullYear()) * 12 + now.getUTCMonth() - then.getUTCMonth();
    };
    const months = new Set(
      counted
        .map((repo) => repo.facts.repo.pushedAt)
        .filter((date): date is string => date !== null && now.getTime() - Date.parse(date) <= 365 * DAY_MS)
        .map(monthIndex),
    );
    const stretch = longestRun(months);
    signals.push(
      signal("consistency", "Consistent contributions", POINTS.activity.consistency, bounded(months.size, "activeMonthsFallback", 12), [
        { repo: PROFILE, detail: `Pushes in ${months.size} of the last 12 months (contribution calendar unavailable)` },
      ]),
      signal(
        "stretch",
        "Longest active stretch",
        POINTS.activity.stretch,
        toward(stretch, "activeStretchMonthsFallback"),
        stretch > 0 ? [{ repo: PROFILE, detail: `${stretch} month(s) in a row with pushes (contribution calendar unavailable)` }] : [],
      ),
      signal("recency", "Recent activity", POINTS.activity.recency, months.size > 0 ? 0.5 : 0, []),
    );
  }

  signals.push(lifespan(counted, authorshipReliable, login));
  return category("activity", signals);
}

/**
 * Long-lived projects: the owner still committed to a repo at least
 * LIFESPAN_DAYS before its last push, and after. When authored commits are
 * unknown, a repo with 10+ commits spanning creation to last push counts at half.
 */
function lifespanValue(repo: WeightedRepo, authorshipReliable: boolean): number {
  const { earlyAuthoredCommits: early, authoredCommitCount: authored, commitCount, createdAt, pushedAt } = repo.facts.repo;
  if (authorshipReliable && early !== undefined && early !== null && authored !== null) {
    if (authored - early < 1) return 0;
    return early >= LIMIT.lifespanEarlyCommits ? 1 : early >= 1 ? 0.5 : 0;
  }
  const span = pushedAt ? (Date.parse(pushedAt) - Date.parse(createdAt)) / DAY_MS : 0;
  return span >= LIFESPAN_DAYS && (commitCount ?? 0) >= 10 ? 0.5 : 0;
}

function lifespan(counted: WeightedRepo[], authorshipReliable: boolean, login: string): Signal {
  // The profile README repo (named after the user) is edited for years by design; it isn't a project.
  const value = (repo: WeightedRepo) => (repo.facts.repo.name.toLowerCase() === login.toLowerCase() ? 0 : lifespanValue(repo, authorshipReliable));
  const lived = counted.filter((repo) => value(repo) > 0);
  return signal(
    "lifespan",
    "Long-lived projects",
    POINTS.activity.lifespan,
    toward(weightedSum(lived, value), "lifespan"),
    evidenceFor(lived, (repo) => {
      const early = repo.facts.repo.earlyAuthoredCommits;
      return early !== undefined && early !== null && authorshipReliable
        ? `${early} of your commits ${LIFESPAN_DAYS}+ days before the last push, and more after${value(repo) < 1 ? " (counted at half)" : ""}${weightNote(repo)}`
        : `Commits from creation to last push span ${LIFESPAN_DAYS}+ days (authorship unknown, counted at half)${weightNote(repo)}`;
    }),
  );
}

/** Messages that say nothing: one word, GitHub's web-editor defaults, keyboard mashing. */
const LOW_EFFORT_MESSAGE =
  /^(?:update|updates|updated|fix|fixes|fixed|bugfix|final|final commit|done|asdf+|test|testing|wip|changes|change|commit|minor|misc|stuff|tmp|temp|save|edit|edits|\.+|-+|initial commit|first commit|init|add files via upload|(?:update|create|delete|add) [\w./-]+)$/i;

/** A commit message that describes the change: at least 3 words and 12 characters, and not a default or filler. */
export function isDescriptiveMessage(message: string): boolean {
  const text = message.trim().replace(/\s+/g, " ");
  return text.length >= 12 && text.split(" ").length >= 3 && !LOW_EFFORT_MESSAGE.test(text) && !/^merge (?:branch|pull request)/i.test(text);
}

function commitMessages(counted: WeightedRepo[], login: string): Signal {
  const own = counted
    .filter((repo) => repo.weight >= LIMIT.breadthMinWeight)
    .flatMap((repo) => (repo.facts.repo.recentCommits ?? []).map((commit) => ({ ...commit, repo: repo.facts.repo.name })))
    .filter((commit) => commit.author !== null && commit.author.toLowerCase() === login.toLowerCase() && !/^merge /i.test(commit.message));
  const descriptive = own.filter((commit) => isDescriptiveMessage(commit.message));
  const share = own.length > 0 ? descriptive.length / own.length : 0;
  // A small sample is judged in proportion: 3 good messages don't prove a habit.
  const fraction = Math.min(1, share / LIMIT.descriptiveShare) * Math.min(1, own.length / LIMIT.commitSample);
  const vague = own.filter((commit) => !isDescriptiveMessage(commit.message)).slice(0, 3);
  return signal(
    "commit-messages",
    "Descriptive commit messages",
    POINTS.engineeringPractices["commit-messages"],
    fraction,
    own.length > 0 ? [{ repo: PROFILE, detail: `${descriptive.length} of your latest ${own.length} commit messages describe the change` }] : [],
    vague.map((commit) => ({ repo: commit.repo, detail: `"${commit.message.slice(0, 60)}" says little about the change` })),
  );
}

function maintenanceValue(repo: WeightedRepo): number {
  const { releases, tags, closedIssues } = repo.facts.repo;
  const released = (releases ?? 0) >= 1 || (tags ?? 0) >= LIMIT.maintenanceTags ? 0.6 : 0;
  const triaged = (closedIssues ?? 0) >= LIMIT.maintenanceClosedIssues ? 0.4 : 0;
  return released + triaged;
}

function maintenance(counted: WeightedRepo[]): Signal {
  const maintained = counted.filter((repo) => maintenanceValue(repo) > 0);
  return signal(
    "maintenance",
    "Releases and closed issues",
    POINTS.engineeringPractices.maintenance,
    toward(weightedSum(maintained, maintenanceValue), "maintenance"),
    evidenceFor(maintained, (repo) => {
      const { releases, tags, closedIssues } = repo.facts.repo;
      const parts = [
        (releases ?? 0) > 0 ? `${releases} release(s)` : (tags ?? 0) > 0 ? `${tags} tag(s)` : "",
        (closedIssues ?? 0) >= LIMIT.maintenanceClosedIssues ? `${closedIssues} closed issues` : "",
      ].filter(Boolean);
      return `${parts.join(", ")}${weightNote(repo)}`;
    }),
  );
}

/**
 * A deduction, not a signal to earn: secrets committed to a repo the user
 * owns cost practice points, `SECRET_PENALTY` per repo up to the cap,
 * whatever the repo's weight (a leaked key is as bad in a tutorial).
 */
function secretsDeduction(counted: WeightedRepo[]): Signal {
  const leaking = counted.filter((repo) => repo.facts.secrets.length > 0);
  const points = leaking.length === 0 ? 0 : -Math.min(SCORING_CONFIG.secrets.cap, leaking.length * SCORING_CONFIG.secrets.perRepo);
  return {
    id: "secrets",
    label: "Committed secrets (deduction)",
    maxPoints: 0,
    points,
    evidence: leaking.flatMap((repo) =>
      repo.facts.secrets.slice(0, 3).map((finding) => ({ repo: repo.facts.repo.name, detail: `${finding.kind} in ${finding.file}` })),
    ),
  };
}

function engineeringPractices(counted: WeightedRepo[], now: Date, login: string): CategoryScore {
  const tested = counted.filter((repo) => repo.facts.testProof.value > 0);
  const untested = counted.filter((repo) => repo.facts.testProof.value === 0 && repo.facts.testProof.note !== "");
  const ciOf = new Map(counted.map((repo) => [repo.facts.repo.name, ciProof(repo.facts.repo, repo.facts.ci, now)]));
  const ciValue = (repo: WeightedRepo) => ciOf.get(repo.facts.repo.name)?.value ?? 0;
  const ci = counted.filter((repo) => ciValue(repo) > 0);
  const brokenCi = counted.filter((repo) => repo.facts.ci.length > 0 && ciValue(repo) === 0);
  const typed = counted.filter((repo) => repo.facts.typeSafety.length > 0);
  const containers = counted.filter((repo) => repo.facts.containers.length > 0);

  return category("engineeringPractices", [
    signal(
      "tests",
      "Automated tests",
      POINTS.engineeringPractices.tests,
      toward(weightedSum(tested, (repo) => repo.facts.testProof.value), "tests"),
      evidenceFor(tested, (repo) => `${repo.facts.testProof.note}${weightNote(repo)}`),
      evidenceFor(untested, (repo) => repo.facts.testProof.note),
    ),
    signal(
      "ci",
      "Continuous integration",
      POINTS.engineeringPractices.ci,
      toward(weightedSum(ci, ciValue), "ci"),
      evidenceFor(ci, (repo) => `${ciOf.get(repo.facts.repo.name)?.note}${weightNote(repo)}`),
      evidenceFor(brokenCi, (repo) => ciOf.get(repo.facts.repo.name)?.note ?? ""),
    ),
    signal("type-safety", "Static typing", POINTS.engineeringPractices["type-safety"], toward(weightedSum(typed), "typed"), evidenceFor(typed, (repo) => `${repo.facts.typeSafety.join(", ")}${weightNote(repo)}`)),
    signal("containers", "Containerization", POINTS.engineeringPractices.containers, toward(weightedSum(containers), "containers"), evidenceFor(containers, (repo) => `${repo.facts.containers.join(", ")}${weightNote(repo)}`)),
    commitMessages(counted, login),
    maintenance(counted),
    secretsDeduction(counted),
  ]);
}

/**
 * Work other people accepted or picked up. Merged pull requests into repos
 * the user doesn't own, merged by someone else, are the hardest signal to
 * fake and the strongest one open to a student. Repos under
 * `externalPrMinStars` stars count at 0.3, all of them together at most one
 * full repo, so PRs into a friend's throwaway repo add little.
 */
function collaboration(counted: WeightedRepo[], login: string, pullRequests: MergedPullRequest[] | null | undefined): CategoryScore {
  const me = login.toLowerCase();
  const byRepo = new Map<string, { stars: number; count: number }>();
  const selfMerged = new Set<string>();
  for (const pr of pullRequests ?? []) {
    if (pr.owner.toLowerCase() === me) continue;
    if (pr.mergedBy === null || pr.mergedBy.toLowerCase() === me || isBotLogin(pr.mergedBy)) {
      selfMerged.add(pr.repo);
      continue;
    }
    const entry = byRepo.get(pr.repo) ?? { stars: pr.stars, count: 0 };
    entry.count += 1;
    byRepo.set(pr.repo, entry);
  }
  const repos = [...byRepo].sort(([a, x], [b, y]) => y.stars - x.stars || a.localeCompare(b));
  const established = repos.filter(([, item]) => item.stars >= LIMIT.externalPrMinStars).length;
  const small = repos.length - established;
  const value = established + Math.min(DISCOUNTED_REPOS_CAP, small * 0.3);

  const reachRepos = counted.filter((repo) => repo.weight >= LIMIT.breadthMinWeight && repo.facts.repo.stars + repo.facts.repo.forks > 0);
  const reach = reachRepos.reduce((sum, repo) => sum + repo.facts.repo.stars + repo.facts.repo.forks, 0);

  return category("collaboration", [
    signal(
      "external-prs",
      "Merged pull requests to others' repos",
      POINTS.collaboration["external-prs"],
      toward(value, "externalPrs"),
      repos.map(([name, item]) => ({
        repo: PROFILE,
        detail: `${name}: ${item.count} merged PR(s), ${item.stars.toLocaleString("en-US")} stars${item.stars < LIMIT.externalPrMinStars ? " (small repo, counted at 30%)" : ""}`,
      })),
      pullRequests === null || pullRequests === undefined
        ? [{ repo: PROFILE, detail: "Pull requests could not be read" }]
        : [...selfMerged].sort().slice(0, 3).map((name) => ({ repo: PROFILE, detail: `${name}: merged by you or a bot, not counted` })),
    ),
    signal(
      "reach",
      "Stars and forks from others",
      POINTS.collaboration.reach,
      toward(reach, "reach"),
      reachRepos.map((repo) => ({ repo: repo.facts.repo.name, detail: `${repo.facts.repo.stars} star(s), ${repo.facts.repo.forks} fork(s)` })),
    ),
  ]);
}

export function scoreProfile(context: ScoringContext): CategoryScore[] {
  const counted: WeightedRepo[] = context.facts
    .map((facts) => ({ facts, weight: context.assessments.get(facts.repo.name)?.weight ?? 0 }))
    .filter((repo) => repo.weight > 0);

  return [
    repositoryQuality(counted),
    projectComplexity(counted),
    skillDiversity(counted, context.technologies, context.techByCategory),
    activity(counted, context.contributions, context.now, context.authorshipReliable, context.login),
    engineeringPractices(counted, context.now, context.login),
    collaboration(counted, context.login, context.mergedPullRequests),
  ];
}
