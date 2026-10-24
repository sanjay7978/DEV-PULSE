import { describe, expect, it } from "vitest";
import {
  type CodeforcesFacts,
  coreTopicCoverage,
  type LeetCodeFacts,
  problemSolving,
  scoreCodeforces,
  scoreLeetCode,
  summarizeCalendar,
  summarizeCodeforcesSubmissions,
} from "@/engine/competitive";

const NOW = new Date("2026-10-24T12:00:00Z");
const DAY = 86_400;
const nowS = Math.floor(NOW.getTime() / 1_000);

function leetcode(overrides: Partial<LeetCodeFacts> = {}): LeetCodeFacts {
  return {
    platform: "leetcode",
    handle: "student",
    solved: { easy: 80, medium: 120, hard: 20 },
    topics: ["Array", "String", "Hash Table", "Two Pointers", "Sliding Window", "Stack", "Binary Search", "Tree", "Depth-First Search", "Breadth-First Search", "Dynamic Programming", "Greedy"].map((name) => ({ name, solved: 12 })),
    languages: [{ name: "Python3", solved: 200 }],
    contest: { rating: 1750, attended: 10, topPercentage: 12.5 },
    activity: { activeDays: 90, submissions: 400, busiestWeekShare: 0.1, lastActiveAt: "2026-10-20T00:00:00.000Z" },
    fetchedAt: NOW.toISOString(),
    ...overrides,
  };
}

function codeforces(overrides: Partial<CodeforcesFacts> = {}): CodeforcesFacts {
  return {
    platform: "codeforces",
    handle: "student_cf",
    rating: 1500,
    maxRating: 1550,
    rank: "specialist",
    maxRank: "specialist",
    registeredAt: "2024-01-01T00:00:00.000Z",
    contests: 20,
    lastContestAt: "2026-10-01T00:00:00.000Z",
    solved: 250,
    solvedByRating: [
      { rating: 800, count: 100 },
      { rating: 1200, count: 100 },
      { rating: 1600, count: 50 },
    ],
    topTags: [{ name: "greedy", count: 90 }],
    activity: { solvedLastYear: 80, activeDays: 60, lastAcceptedAt: "2026-10-01T00:00:00.000Z" },
    fetchedAt: NOW.toISOString(),
    ...overrides,
  };
}

const points = (score: ReturnType<typeof scoreLeetCode>, id: string) => score.signals.find((item) => item.id === id)!.points;

describe("scoreLeetCode", () => {
  it("scores a solid student profile with evidence for every signal", () => {
    const score = scoreLeetCode(leetcode());
    expect(score.score).toBeGreaterThan(60);
    expect(score.score).toBeLessThanOrEqual(100);
    for (const item of score.signals) {
      expect(item.points).toBeLessThanOrEqual(item.max);
      expect(item.evidence.length).toBeGreaterThan(10);
    }
    expect(score.signals.reduce((sum, item) => sum + item.max, 0)).toBe(100);
  });

  it("gives an empty account zero, not an error", () => {
    const score = scoreLeetCode(leetcode({ solved: { easy: 0, medium: 0, hard: 0 }, topics: [], contest: null, activity: { activeDays: 0, submissions: 0, busiestWeekShare: 0, lastActiveAt: null } }));
    expect(score.score).toBe(0);
    expect(score.flags).toEqual([]);
  });

  it("adversarial: hundreds of easy problems can't buy depth, and are flagged", () => {
    const farm = scoreLeetCode(leetcode({ solved: { easy: 900, medium: 5, hard: 0 }, contest: null }));
    expect(points(farm, "volume")).toBe(30);
    expect(points(farm, "medium")).toBeLessThan(1);
    expect(points(farm, "hard")).toBe(0);
    expect(farm.flags.join(" ")).toMatch(/99% of solved problems are easy/);
    expect(farm.score).toBeLessThan(scoreLeetCode(leetcode()).score);
  });

  it("adversarial: a one-week burst is flagged", () => {
    const burst = scoreLeetCode(leetcode({ activity: { activeDays: 7, submissions: 300, busiestWeekShare: 0.95, lastActiveAt: null } }));
    expect(burst.flags.join(" ")).toMatch(/95% of the past year's submissions happened within a single week/);
  });

  it("ignores a contest rating from fewer than 3 contests", () => {
    const lucky = scoreLeetCode(leetcode({ contest: { rating: 2400, attended: 1, topPercentage: 1 } }));
    expect(points(lucky, "contest")).toBe(0);
    expect(lucky.signals.find((item) => item.id === "contest")!.evidence).toMatch(/3 are needed/);
  });

  it("counts renamed tags under one topic", () => {
    const { covered } = coreTopicCoverage([
      { name: "Heap", solved: 6 },
      { name: "Graph", solved: 7 },
      { name: "Union Find", solved: 5 },
      { name: "Array", solved: 4 },
    ]);
    expect(covered).toEqual(["Graph Theory", "Heap (Priority Queue)", "Union-Find"]);
  });
});

describe("scoreCodeforces", () => {
  it("scores rating, contests, solved and recent practice", () => {
    const score = scoreCodeforces(codeforces());
    expect(score.signals.reduce((sum, item) => sum + item.max, 0)).toBe(100);
    expect(score.score).toBeGreaterThan(40);
    expect(score.score).toBeLessThan(90);
  });

  it("a rating from fewer than 3 contests counts for nothing", () => {
    const score = scoreCodeforces(codeforces({ contests: 2, maxRating: 1900 }));
    expect(score.signals.find((item) => item.id === "rating")!.points).toBe(0);
  });

  it("adversarial: 300 of the easiest problems are worth less than 100 rated 2000+", () => {
    const solvedPoints = (facts: Partial<CodeforcesFacts>) => scoreCodeforces(codeforces(facts)).signals.find((item) => item.id === "solved")!.points;
    const farm = solvedPoints({ solved: 300, solvedByRating: [{ rating: 800, count: 300 }] });
    const hard = solvedPoints({ solved: 100, solvedByRating: [{ rating: 2000, count: 100 }] });
    expect(farm).toBe(18.8);
    expect(hard).toBe(25);
    expect(farm).toBeLessThan(hard);
  });

  it("flags inactivity and a large fall from peak", () => {
    const score = scoreCodeforces(codeforces({ rating: 1300, maxRating: 1700, activity: { solvedLastYear: 0, activeDays: 0, lastAcceptedAt: null } }));
    expect(score.flags).toEqual(["No accepted solutions in the past year.", "Current rating 1300 is well below the peak of 1700."]);
  });
});

describe("problemSolving", () => {
  it("is not assessed (null), never zero, without any platform", () => {
    expect(problemSolving(null, null)).toEqual({ score: null, basis: null, leetcode: null, codeforces: null });
  });

  it("uses the stronger platform, so using only one is never a penalty", () => {
    const lcOnly = problemSolving(leetcode(), null);
    expect(lcOnly.basis).toBe("leetcode");
    const both = problemSolving(leetcode({ solved: { easy: 5, medium: 0, hard: 0 }, contest: null, topics: [] }), codeforces());
    expect(both.basis).toBe("codeforces");
    expect(both.score).toBe(scoreCodeforces(codeforces()).score);
  });
});

describe("summarizeCalendar", () => {
  it("counts the past 365 days only and finds the busiest week", () => {
    const calendar = {
      [String(nowS - 400 * DAY)]: 50, // over a year ago: ignored
      [String(nowS - 30 * DAY)]: 10,
      [String(nowS - 29 * DAY)]: 10,
      [String(nowS - 25 * DAY)]: 20,
      [String(nowS - 2 * DAY)]: 10,
    };
    expect(summarizeCalendar(calendar, NOW)).toEqual({ activeDays: 4, submissions: 50, busiestWeekShare: 0.8, lastActiveAt: new Date(Math.floor((nowS - 2 * DAY) / DAY) * DAY * 1_000).toISOString() });
  });

  it("handles an empty calendar", () => {
    expect(summarizeCalendar({}, NOW)).toEqual({ activeDays: 0, submissions: 0, busiestWeekShare: 0, lastActiveAt: null });
  });
});

describe("summarizeCodeforcesSubmissions", () => {
  const sub = (contestId: number, index: string, verdict: string, ago: number, rating?: number, tags: string[] = []) => ({
    verdict,
    creationTimeSeconds: nowS - ago * DAY,
    problem: { contestId, index, rating, tags },
  });

  it("counts each problem once, accepted only, banded by rating", () => {
    const summary = summarizeCodeforcesSubmissions(
      [
        sub(1, "A", "OK", 10, 800, ["math"]),
        sub(1, "A", "OK", 5, 800, ["math"]), // the same problem again
        sub(1, "B", "WRONG_ANSWER", 4, 1200),
        sub(2, "C", "OK", 500, 1650, ["dp", "math"]), // solved over a year ago
        sub(3, "D", "OK", 3, undefined, []),
      ],
      NOW,
    );
    expect(summary.solved).toBe(3);
    expect(summary.solvedByRating).toEqual([
      { rating: 0, count: 1 },
      { rating: 800, count: 1 },
      { rating: 1600, count: 1 },
    ]);
    expect(summary.topTags[0]).toEqual({ name: "math", count: 2 });
    expect(summary.activity.solvedLastYear).toBe(2);
    expect(summary.activity.activeDays).toBe(3);
  });
});
