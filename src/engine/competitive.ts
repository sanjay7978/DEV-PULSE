/**
 * Problem-solving evidence from LeetCode and Codeforces. Pure and
 * deterministic, like the rest of the engine: the fetchers reduce each
 * platform's public data to the facts below, and these functions score them.
 *
 * Every point comes with the numbers that earned it. A platform someone
 * doesn't use is "not assessed", never zero, and the problem-solving
 * dimension takes the stronger of the two platforms, so nobody is penalized
 * for preferring one.
 */

export const COMPETITIVE_SCORING_VERSION = 1;

export interface LeetCodeFacts {
  platform: "leetcode";
  handle: string;
  solved: { easy: number; medium: number; hard: number };
  /** Problems solved per topic tag (all of LeetCode's tag groups). */
  topics: Array<{ name: string; solved: number }>;
  languages: Array<{ name: string; solved: number }>;
  /** Null when the person has no rated contests. */
  contest: { rating: number; attended: number; topPercentage: number | null } | null;
  activity: {
    /** Days with at least one submission in the 365 days before fetching. */
    activeDays: number;
    submissions: number;
    /** Share of those submissions in the busiest 7-day window (0–1). */
    busiestWeekShare: number;
    lastActiveAt: string | null;
  };
  fetchedAt: string;
}

export interface CodeforcesFacts {
  platform: "codeforces";
  handle: string;
  rating: number | null;
  maxRating: number | null;
  rank: string | null;
  maxRank: string | null;
  registeredAt: string;
  /** Rated contests. */
  contests: number;
  lastContestAt: string | null;
  /** Unique problems with an accepted verdict. */
  solved: number;
  /** Unique solved problems per difficulty band (Codeforces problem rating, rounded down to 100s); unrated problems use 0. */
  solvedByRating: Array<{ rating: number; count: number }>;
  topTags: Array<{ name: string; count: number }>;
  activity: { solvedLastYear: number; activeDays: number; lastAcceptedAt: string | null };
  fetchedAt: string;
}

export interface CompetitiveSignal {
  id: string;
  label: string;
  points: number;
  max: number;
  evidence: string;
}

export interface CompetitiveScore {
  platform: "leetcode" | "codeforces";
  handle: string;
  score: number;
  signals: CompetitiveSignal[];
  /** Things a reviewer should know that the number doesn't show. */
  flags: string[];
}

export interface ProblemSolving {
  /** Null when neither platform is linked or fetched: "not assessed", not zero. */
  score: number | null;
  /** The platform the score comes from (the stronger one). */
  basis: "leetcode" | "codeforces" | null;
  leetcode: CompetitiveScore | null;
  codeforces: CompetitiveScore | null;
}

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
const round1 = (value: number) => Math.round(value * 10) / 10;
const plural = (count: number, word: string) => `${count.toLocaleString("en-US")} ${word}${count === 1 ? "" : "s"}`;

function signal(id: string, label: string, max: number, fraction: number, evidence: string): CompetitiveSignal {
  return { id, label, points: round1(max * clamp01(fraction)), max, evidence };
}

function total(signals: CompetitiveSignal[]): number {
  return Math.round(signals.reduce((sum, item) => sum + item.points, 0));
}

/**
 * Core data-structure and algorithm topics, as LeetCode names them. Breadth
 * counts a topic once at least BREADTH_MIN problems in it are solved.
 */
export const CORE_TOPICS = [
  "Array",
  "String",
  "Hash Table",
  "Two Pointers",
  "Sliding Window",
  "Stack",
  "Linked List",
  "Binary Search",
  "Sorting",
  "Tree",
  "Graph Theory",
  "Depth-First Search",
  "Breadth-First Search",
  "Heap (Priority Queue)",
  "Greedy",
  "Dynamic Programming",
  "Backtracking",
  "Trie",
  "Union-Find",
  "Bit Manipulation",
] as const;
const BREADTH_MIN = 5;
const BREADTH_FULL = 12;

/** LeetCode has renamed some tags over time; count them under one name. */
const TOPIC_ALIASES: Record<string, (typeof CORE_TOPICS)[number]> = {
  Graph: "Graph Theory",
  Heap: "Heap (Priority Queue)",
  "Union Find": "Union-Find",
};

export function coreTopicCoverage(topics: LeetCodeFacts["topics"]): { covered: string[]; weakest: string[] } {
  const solved = new Map<string, number>();
  for (const topic of topics) {
    const name = TOPIC_ALIASES[topic.name] ?? topic.name;
    solved.set(name, Math.max(solved.get(name) ?? 0, topic.solved));
  }
  const covered = CORE_TOPICS.filter((name) => (solved.get(name) ?? 0) >= BREADTH_MIN);
  const weakest = CORE_TOPICS.filter((name) => (solved.get(name) ?? 0) < BREADTH_MIN);
  return { covered, weakest };
}

export function scoreLeetCode(facts: LeetCodeFacts): CompetitiveScore {
  const { easy, medium, hard } = facts.solved;
  const all = easy + medium + hard;
  const weighted = easy + 2 * medium + 3 * hard;
  const { covered, weakest } = coreTopicCoverage(facts.topics);
  const contest = facts.contest && facts.contest.attended >= 3 ? facts.contest : null;

  const signals = [
    signal("volume", "Problems solved", 30, weighted / 500, `${plural(all, "problem")} (${easy} easy, ${medium} medium, ${hard} hard); hard counts 3×, medium 2×`),
    signal("medium", "Medium problems", 15, medium / 150, `${plural(medium, "medium problem")} solved (150 for full points)`),
    signal("hard", "Hard problems", 10, hard / 30, `${plural(hard, "hard problem")} solved (30 for full points)`),
    signal(
      "breadth",
      "Topic breadth",
      20,
      covered.length / BREADTH_FULL,
      covered.length > 0
        ? `${covered.length} of ${CORE_TOPICS.length} core topics with ${BREADTH_MIN}+ solved: ${covered.join(", ")}`
        : `No core topic has ${BREADTH_MIN}+ solved problems yet`,
    ),
    signal(
      "contest",
      "Contest rating",
      15,
      contest ? (contest.rating - 1400) / 700 : 0,
      contest
        ? `Rating ${Math.round(contest.rating)} over ${plural(contest.attended, "contest")}${contest.topPercentage !== null ? ` (top ${contest.topPercentage}%)` : ""}; 1400 → 0, 2100 → full`
        : facts.contest
          ? `Only ${plural(facts.contest.attended, "rated contest")}; 3 are needed for the rating to count`
          : "No rated contests",
    ),
    signal("consistency", "Consistency", 10, facts.activity.activeDays / 120, `${plural(facts.activity.activeDays, "active day")} in the past year (120 for full points)`),
  ];

  const flags: string[] = [];
  if (all >= 30 && easy / all > 0.8) flags.push(`${Math.round((easy / all) * 100)}% of solved problems are easy.`);
  if (facts.activity.submissions >= 50 && facts.activity.busiestWeekShare > 0.6) {
    flags.push(`${Math.round(facts.activity.busiestWeekShare * 100)}% of the past year's submissions happened within a single week.`);
  }
  if (all > 0 && weakest.length > 0 && covered.length >= 4) flags.push(`Little practice yet in: ${weakest.slice(0, 5).join(", ")}.`);

  return { platform: "leetcode", handle: facts.handle, score: total(signals), signals, flags };
}

/** Weight of a solved Codeforces problem by its rating; unrated problems count as easy. */
function codeforcesWeight(rating: number): number {
  if (rating >= 2000) return 4;
  if (rating >= 1600) return 3;
  if (rating >= 1200) return 2;
  return 1;
}

export function scoreCodeforces(facts: CodeforcesFacts): CompetitiveScore {
  const weighted = facts.solvedByRating.reduce((sum, band) => sum + codeforcesWeight(band.rating) * band.count, 0);
  const atLeast1600 = facts.solvedByRating.filter((band) => band.rating >= 1600).reduce((sum, band) => sum + band.count, 0);
  const rated = facts.maxRating !== null && facts.contests >= 3;

  const signals = [
    signal(
      "rating",
      "Contest rating",
      45,
      rated ? (facts.maxRating! - 1000) / 1100 : 0,
      rated
        ? `Max rating ${facts.maxRating}${facts.maxRank ? ` (${facts.maxRank})` : ""}${facts.rating !== null && facts.rating !== facts.maxRating ? `, now ${facts.rating}` : ""}; 1000 → 0, 2100 → full`
        : facts.contests > 0
          ? `Only ${plural(facts.contests, "rated contest")}; 3 are needed for the rating to count`
          : "No rated contests",
    ),
    signal("contests", "Contests", 15, facts.contests / 25, `${plural(facts.contests, "rated contest")} (25 for full points)`),
    signal(
      "solved",
      "Problems solved",
      25,
      weighted / 400,
      `${plural(facts.solved, "problem")} solved, ${atLeast1600} rated 1600+; harder problems count up to 4×`,
    ),
    signal("recent", "Recent practice", 15, facts.activity.solvedLastYear / 60, `${plural(facts.activity.solvedLastYear, "problem")} solved in the past year (60 for full points)`),
  ];

  const flags: string[] = [];
  if (facts.solved >= 30 && facts.activity.solvedLastYear === 0) flags.push("No accepted solutions in the past year.");
  if (facts.rating !== null && facts.maxRating !== null && facts.maxRating - facts.rating >= 300) {
    flags.push(`Current rating ${facts.rating} is well below the peak of ${facts.maxRating}.`);
  }

  return { platform: "codeforces", handle: facts.handle, score: total(signals), signals, flags };
}

/** The problem-solving dimension: the stronger platform's score, with both shown. */
export function problemSolving(leetcode: LeetCodeFacts | null, codeforces: CodeforcesFacts | null): ProblemSolving {
  const lc = leetcode ? scoreLeetCode(leetcode) : null;
  const cf = codeforces ? scoreCodeforces(codeforces) : null;
  if (!lc && !cf) return { score: null, basis: null, leetcode: null, codeforces: null };
  const best = !cf || (lc && lc.score >= cf.score) ? lc! : cf;
  return { score: best.score, basis: best.platform, leetcode: lc, codeforces: cf };
}

// ---------------------------------------------------------------------------
// Reducing raw activity to facts (shared by the fetchers, pure for testing).

const DAY_S = 86_400;

/**
 * Activity in the 365 days before `now` from a {unixSeconds: count} calendar.
 * busiestWeekShare is the largest share of submissions in any 7-day window.
 */
export function summarizeCalendar(calendar: Record<string, number>, now: Date): LeetCodeFacts["activity"] {
  const end = Math.floor(now.getTime() / 1_000);
  const start = end - 365 * DAY_S;
  const days = Object.entries(calendar)
    .map(([timestamp, count]) => ({ day: Math.floor(Number(timestamp) / DAY_S), count }))
    .filter(({ day, count }) => Number.isFinite(day) && count > 0 && day * DAY_S >= start && day * DAY_S <= end)
    .sort((a, b) => a.day - b.day);
  const submissions = days.reduce((sum, { count }) => sum + count, 0);
  let busiest = 0;
  let windowSum = 0;
  let left = 0;
  for (let right = 0; right < days.length; right++) {
    windowSum += days[right].count;
    while (days[right].day - days[left].day >= 7) windowSum -= days[left++].count;
    busiest = Math.max(busiest, windowSum);
  }
  const last = days.at(-1);
  return {
    activeDays: new Set(days.map(({ day }) => day)).size,
    submissions,
    busiestWeekShare: submissions > 0 ? Math.round((busiest / submissions) * 100) / 100 : 0,
    lastActiveAt: last ? new Date(last.day * DAY_S * 1_000).toISOString() : null,
  };
}

export interface CodeforcesSubmission {
  verdict?: string;
  creationTimeSeconds: number;
  problem: { contestId?: number; problemsetName?: string; index: string; rating?: number; tags: string[] };
}

/** Unique accepted problems, their difficulty bands, top tags, and last-year activity. */
export function summarizeCodeforcesSubmissions(submissions: CodeforcesSubmission[], now: Date): Pick<CodeforcesFacts, "solved" | "solvedByRating" | "topTags" | "activity"> {
  const yearAgo = now.getTime() / 1_000 - 365 * DAY_S;
  const solved = new Map<string, CodeforcesSubmission>();
  const activeDays = new Set<number>();
  let lastAccepted = 0;
  for (const submission of submissions) {
    if (submission.verdict !== "OK") continue;
    const key = `${submission.problem.contestId ?? submission.problem.problemsetName ?? "?"}-${submission.problem.index}`;
    const first = solved.get(key);
    if (!first || submission.creationTimeSeconds < first.creationTimeSeconds) solved.set(key, submission);
    lastAccepted = Math.max(lastAccepted, submission.creationTimeSeconds);
    if (submission.creationTimeSeconds >= yearAgo) activeDays.add(Math.floor(submission.creationTimeSeconds / DAY_S));
  }
  const bands = new Map<number, number>();
  const tags = new Map<string, number>();
  let solvedLastYear = 0;
  for (const submission of solved.values()) {
    const band = submission.problem.rating ? Math.floor(submission.problem.rating / 100) * 100 : 0;
    bands.set(band, (bands.get(band) ?? 0) + 1);
    for (const tag of submission.problem.tags) tags.set(tag, (tags.get(tag) ?? 0) + 1);
    if (submission.creationTimeSeconds >= yearAgo) solvedLastYear += 1;
  }
  return {
    solved: solved.size,
    solvedByRating: [...bands.entries()].sort((a, b) => a[0] - b[0]).map(([rating, count]) => ({ rating, count })),
    topTags: [...tags.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 10).map(([name, count]) => ({ name, count })),
    activity: { solvedLastYear, activeDays: activeDays.size, lastAcceptedAt: lastAccepted ? new Date(lastAccepted * 1_000).toISOString() : null },
  };
}
