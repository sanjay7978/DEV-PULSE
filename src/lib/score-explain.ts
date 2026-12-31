import type { AnalysisResult, ScoreSnapshot } from "@/lib/schemas";

/**
 * "What changed" in words: each score signal's points and evidence are kept
 * with the snapshot, so a change between two analyses can be tied to the
 * repo that caused it ("+6 because you added tests to DriveEase"). Pure and
 * client-safe; only snapshots of the same scoring version are compared.
 */

export type SnapshotSignals = NonNullable<ScoreSnapshot["signals"]>;

/** The engine's profile-wide evidence marker (src/engine/scoring.ts). */
const PROFILE = "(profile)";
const MAX_EVIDENCE = 15;
const NAME_MAX = 40;

const round1 = (value: number) => Math.round(value * 10) / 10;

/** A short, stable key per evidence item, so two analyses can be compared item by item. */
export function evidenceKey(signalId: string, evidence: { repo: string; detail: string }): string {
  const { repo, detail } = evidence;
  switch (signalId) {
    case "technologies":
      return detail.split(" — ")[0].trim();
    case "categories":
      return detail.split(":")[0].trim();
    case "integration-breadth":
      return detail.split(" (")[0].trim();
    case "consistency": {
      const weeks = /^(\d+) of the last 52 weeks/.exec(detail);
      if (weeks) return `${weeks[1]} weeks`;
      const months = /^Pushes in (\d+) of the last 12 months/.exec(detail);
      return months ? `${months[1]} months` : detail.slice(0, 60);
    }
    case "external-prs":
      return detail.split(":")[0].trim();
    case "commit-messages": {
      const share = /^(\d+) of your latest (\d+)/.exec(detail);
      return share ? `${share[1]}/${share[2]} descriptive` : detail.slice(0, 60);
    }
    case "stretch": {
      const run = /^(\d+) (week|month)/.exec(detail);
      return run ? `${run[1]} ${run[2]}s` : detail.slice(0, 60);
    }
    case "recency": {
      const days = /(\d+) day/.exec(detail);
      return days ? `${days[1]} days` : detail.slice(0, 60);
    }
    default:
      return repo;
  }
}

/** Every signal's points and evidence keys, for the snapshot. */
export function snapshotSignals(result: Pick<AnalysisResult, "scoring">): SnapshotSignals {
  return Object.fromEntries(
    result.scoring.categories.flatMap((category) =>
      category.signals.map((signal) => [
        signal.id,
        {
          p: round1(signal.points),
          e: signal.evidence.slice(0, MAX_EVIDENCE).map((item) => [item.repo.slice(0, 200), evidenceKey(signal.id, item).slice(0, 200)] as [string, string]),
        },
      ]),
    ),
  );
}

// ---------------------------------------------------------------- words

/** Signal → category and label, as in src/engine/scoring.ts. Unknown ids fall back to the id. */
const SIGNALS: Record<string, { category: string; label: string }> = {
  "readme-coverage": { category: "repositoryQuality", label: "Substantive READMEs" },
  "readme-depth": { category: "repositoryQuality", label: "Structured docs" },
  "live-demo": { category: "repositoryQuality", label: "Live demos" },
  license: { category: "repositoryQuality", label: "Licenses" },
  metadata: { category: "repositoryQuality", label: "Descriptions and topics" },
  "multi-layer": { category: "projectComplexity", label: "Multi-layer apps and deep codebases" },
  "integration-breadth": { category: "projectComplexity", label: "Breadth of integrations and fields" },
  "substantial-code": { category: "projectComplexity", label: "Substantial codebases" },
  categories: { category: "skillDiversity", label: "Engineering areas covered" },
  technologies: { category: "skillDiversity", label: "Code-backed technologies" },
  consistency: { category: "activity", label: "Consistent contributions" },
  recency: { category: "activity", label: "Recent activity" },
  stretch: { category: "activity", label: "Longest active stretch" },
  lifespan: { category: "activity", label: "Long-lived projects" },
  tests: { category: "engineeringPractices", label: "Automated tests" },
  ci: { category: "engineeringPractices", label: "Continuous integration" },
  "type-safety": { category: "engineeringPractices", label: "Static typing" },
  containers: { category: "engineeringPractices", label: "Containerization" },
  "commit-messages": { category: "engineeringPractices", label: "Descriptive commit messages" },
  maintenance: { category: "engineeringPractices", label: "Releases and closed issues" },
  "external-prs": { category: "collaboration", label: "Merged pull requests to others' repos" },
  reach: { category: "collaboration", label: "Stars and forks from others" },
  secrets: { category: "engineeringPractices", label: "Committed secrets" },
};

export function signalInfo(id: string): { category: string; label: string } {
  return SIGNALS[id] ?? { category: "other", label: id };
}

export function shortRepo(name: string): string {
  return name.length > NAME_MAX ? `${name.slice(0, NAME_MAX - 1)}…` : name;
}

/** "A", "A and B", "A, B and 3 more". */
export function joinNames(names: string[], max = 2): string {
  const shown = names.slice(0, max).map(shortRepo);
  const rest = names.length - shown.length;
  if (rest > 0) return `${shown.join(", ")} and ${rest} more`;
  return shown.length <= 1 ? (shown[0] ?? "") : `${shown.slice(0, -1).join(", ")} and ${shown.at(-1)}`;
}

/** What the user did, as a clause that follows "you" ("added tests to X"), or a clause with its own subject. */
interface Clause {
  you: boolean;
  text: string;
}

const GAINED: Record<string, (names: string) => Clause> = {
  "readme-coverage": (names) => ({ you: true, text: `wrote a README for ${names}` }),
  "readme-depth": (names) => ({ you: true, text: `added setup docs to ${names}` }),
  "live-demo": (names) => ({ you: true, text: `linked a live demo for ${names}` }),
  license: (names) => ({ you: true, text: `licensed ${names}` }),
  metadata: (names) => ({ you: true, text: `described ${names} with topics` }),
  "multi-layer": (names) => ({ you: true, text: `grew ${names} into a multi-layer app or a deep codebase` }),
  "integration-breadth": (names) => ({ you: true, text: `added ${names} to a project` }),
  "substantial-code": (names) => ({ you: true, text: `grew ${names} past 40 KB of code` }),
  categories: (names) => ({ you: false, text: `the profile now covers ${names}` }),
  technologies: (names) => ({ you: false, text: `${names} ${names.includes(" and ") ? "are" : "is"} now backed by code` }),
  tests: (names) => ({ you: true, text: `added tests to ${names}` }),
  ci: (names) => ({ you: true, text: `set up CI in ${names}` }),
  "type-safety": (names) => ({ you: true, text: `added type checking to ${names}` }),
  containers: (names) => ({ you: true, text: `added Docker to ${names}` }),
  lifespan: (names) => ({ you: true, text: `kept ${names} going for months` }),
  maintenance: (names) => ({ you: true, text: `shipped a release or closed issues in ${names}` }),
  "external-prs": (names) => ({ you: true, text: `got a pull request merged in ${names}` }),
  reach: (names) => ({ you: false, text: `others starred or forked ${names}` }),
  secrets: (names) => ({ you: true, text: `removed committed secrets from ${names}` }),
};

const LOST: Record<string, (names: string) => string> = {
  secrets: (names) => `secrets were committed to ${names}`,
  categories: (names) => `the profile no longer covers ${names}`,
  technologies: (names) => `${names} no longer backed by code`,
  "integration-breadth": (names) => `${names} no longer in any project`,
};

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function numberOf(key: string | undefined): number | null {
  const match = key ? /^(\d+)/.exec(key) : null;
  return match ? Number(match[1]) : null;
}

export interface ChangeReason {
  signalId: string;
  category: string;
  label: string;
  /** Points this signal moved (one decimal). */
  delta: number;
  gained: string[];
  lost: string[];
  /** For lists: "Added tests to DriveEase". */
  sentence: string;
  /** For the headline: "you added tests to DriveEase"; null when nothing specific changed. */
  clause: string | null;
}

function keysOf(entry: SnapshotSignals[string] | undefined): Map<string, string> {
  return new Map((entry?.e ?? []).map(([repo, key]) => [key, repo]));
}

function reasonFor(id: string, before: SnapshotSignals[string] | undefined, after: SnapshotSignals[string] | undefined): ChangeReason | null {
  const delta = round1((after?.p ?? 0) - (before?.p ?? 0));
  const { category, label } = signalInfo(id);
  const old = keysOf(before);
  const now = keysOf(after);
  const counted = (key: string, repo: string) => key !== PROFILE && repo !== undefined;

  let gained: string[] = [];
  let lost: string[] = [];
  let clause: Clause | null = null;

  if (id === "consistency" || id === "recency") {
    const from = numberOf([...old.keys()][0]);
    const to = numberOf([...now.keys()][0]);
    if (from !== null && to !== null && from !== to) {
      const unit = [...now.keys()][0]?.includes("months") ? "active months" : id === "consistency" ? "active weeks" : null;
      clause = unit
        ? { you: false, text: `${unit} went from ${from} to ${to}` }
        : { you: false, text: `the last contribution was ${to} day${to === 1 ? "" : "s"} ago (was ${from})` };
    }
  } else {
    gained = [...now].filter(([key, repo]) => !old.has(key) && counted(key, repo)).map(([key]) => key).sort();
    lost = [...old].filter(([key, repo]) => !now.has(key) && counted(key, repo)).map(([key]) => key).sort();
    if (delta >= 0 && gained.length > 0) clause = (GAINED[id] ?? ((names) => ({ you: false, text: `${label}: ${names}` })))(joinNames(gained));
    else if (delta <= 0 && lost.length > 0) {
      const names = joinNames(lost);
      clause = { you: false, text: LOST[id]?.(names) ?? `${names} no longer ${lost.length === 1 ? "counts" : "count"} for ${label.toLowerCase()}` };
    }
  }

  if (delta === 0 && !clause) return null;
  if (delta === 0 && gained.length === 0 && lost.length === 0 && id !== "consistency" && id !== "recency") return null;
  const sign = delta > 0 ? `+${delta}` : `${delta}`;
  return {
    signalId: id,
    category,
    label,
    delta,
    gained,
    lost,
    sentence: clause ? capitalize(clause.text) : `${label} ${sign}`,
    clause: clause ? (clause.you ? `you ${clause.text}` : clause.text) : null,
  };
}

export interface ExplainedChange {
  previous: ScoreSnapshot;
  latest: ScoreSnapshot;
  scoreDelta: number;
  reasons: ChangeReason[];
  /** The signal deltas, summed; differs from scoreDelta by the per-category rounding. */
  signalTotal: number;
}

/** Why the score moved between two snapshots; null across scoring versions or when either snapshot has no signals. */
export function explainChange(previous: ScoreSnapshot, latest: ScoreSnapshot): ExplainedChange | null {
  if (previous.scoringVersion !== latest.scoringVersion || !previous.signals || !latest.signals) return null;
  const ids = [...new Set([...Object.keys(previous.signals), ...Object.keys(latest.signals)])].sort();
  const reasons = ids
    .flatMap((id) => reasonFor(id, previous.signals?.[id], latest.signals?.[id]) ?? [])
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || Number(b.clause !== null) - Number(a.clause !== null) || a.signalId.localeCompare(b.signalId));
  return {
    previous,
    latest,
    scoreDelta: latest.score - previous.score,
    reasons,
    signalTotal: round1(reasons.reduce((sum, reason) => sum + reason.delta, 0)),
  };
}

/** "+6 because you added tests to DriveEase and set up CI in Fin-Track". */
export function changeHeadline(change: ExplainedChange): string {
  const { scoreDelta } = change;
  if (scoreDelta === 0) return change.reasons.length > 0 ? "No change in the score, though the evidence moved" : "No change in the score";
  const direction = scoreDelta > 0 ? 1 : -1;
  const clauses = change.reasons
    .filter((reason) => Math.sign(reason.delta) === direction && reason.clause)
    .slice(0, 2)
    .map((reason) => reason.clause as string);
  const sign = scoreDelta > 0 ? `+${scoreDelta}` : `−${Math.abs(scoreDelta)}`;
  if (clauses.length === 0) {
    const top = change.reasons.find((reason) => Math.sign(reason.delta) === direction);
    return top ? `${sign} from ${top.label.toLowerCase()}` : sign;
  }
  return `${sign} because ${clauses.join(" and ")}`;
}
