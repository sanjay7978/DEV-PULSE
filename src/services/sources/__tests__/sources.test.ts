import { afterEach, describe, expect, it, vi } from "vitest";
import { normalizeHandle, optionalHandleSchema } from "@/lib/coding-handles";
import { codeforcesFactsSchema, leetCodeFactsSchema } from "@/lib/coding-schemas";
import { candidateInputSchema } from "@/lib/hire-schemas";
import { fetchCodeforces } from "@/services/sources/codeforces";
import { fetchLeetCode } from "@/services/sources/leetcode";

const NOW = new Date("2026-10-24T12:00:00Z");

function respond(...bodies: Array<{ status?: number; body: unknown }>) {
  const fetchMock = vi.fn();
  for (const { status = 200, body } of bodies) fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

describe("handles", () => {
  it.each([
    ["leetcode", "https://leetcode.com/u/priya_k/", "priya_k"],
    ["leetcode", "leetcode.com/priya_k", "priya_k"],
    ["leetcode", "@priya_k", "priya_k"],
    ["codeforces", "https://codeforces.com/profile/tourist", "tourist"],
    ["codeforces", "codeforces.com/profile/Um_nik?locale=en", "Um_nik"],
  ] as const)("%s %s → %s", (platform, input, handle) => {
    expect(normalizeHandle(platform, input)).toBe(handle);
  });

  it("rejects things that aren't handles", () => {
    expect(optionalHandleSchema("codeforces").safeParse("ab").success).toBe(false);
    expect(optionalHandleSchema("leetcode").safeParse("has space").success).toBe(false);
    expect(optionalHandleSchema("leetcode").parse("")).toBeNull();
  });

  it("candidates accept coding handles as links", () => {
    const parsed = candidateInputSchema.parse({ name: "Priya", leetcodeUsername: "https://leetcode.com/u/priya_k/", codeforcesHandle: "codeforces.com/profile/priya_cf" });
    expect(parsed).toMatchObject({ leetcodeUsername: "priya_k", codeforcesHandle: "priya_cf" });
  });
});

describe("fetchLeetCode", () => {
  const user = {
    username: "Priya_K",
    submitStatsGlobal: { acSubmissionNum: [{ difficulty: "All", count: 60 }, { difficulty: "Easy", count: 30 }, { difficulty: "Medium", count: 25 }, { difficulty: "Hard", count: 5 }] },
    languageProblemCount: [{ languageName: "C++", problemsSolved: 60 }],
    tagProblemCounts: { advanced: [{ tagName: "Dynamic Programming", problemsSolved: 8 }], intermediate: null, fundamental: [{ tagName: "Array", problemsSolved: 40 }, { tagName: "Matrix", problemsSolved: 0 }] },
    thisYear: { submissionCalendar: JSON.stringify({ [String(Math.floor(NOW.getTime() / 1_000) - 86_400)]: 4 }) },
    lastYear: { submissionCalendar: "not json" },
  };

  it("reduces the response to validated facts with the canonical handle", async () => {
    const fetchMock = respond({ body: { data: { matchedUser: user, userContestRanking: { attendedContestsCount: 4, rating: 1612.7, topPercentage: 22.1 } } } });
    const facts = await fetchLeetCode("priya_k", NOW);
    expect(leetCodeFactsSchema.parse(facts)).toEqual(facts);
    expect(facts).toMatchObject({ handle: "Priya_K", solved: { easy: 30, medium: 25, hard: 5 }, contest: { rating: 1613, attended: 4 } });
    expect(facts.topics).toEqual([{ name: "Array", solved: 40 }, { name: "Dynamic Programming", solved: 8 }]);
    expect(facts.activity.activeDays).toBe(1);
    // The handle travels as a GraphQL variable, never inside the query text.
    expect(JSON.parse(fetchMock.mock.calls[0][1].body as string).variables.username).toBe("priya_k");
  });

  it("maps a missing user to 404 and a broken response to 503", async () => {
    respond({ body: { errors: [{ message: "That user does not exist." }], data: { matchedUser: null, userContestRanking: null } } });
    await expect(fetchLeetCode("ghost", NOW)).rejects.toMatchObject({ code: "CODING_PROFILE_NOT_FOUND", statusCode: 404 });
    respond({ status: 403, body: { message: "blocked" } });
    await expect(fetchLeetCode("anyone", NOW)).rejects.toMatchObject({ code: "CODING_PROFILE_UNAVAILABLE", statusCode: 503 });
    respond({ body: { data: { matchedUser: { username: 42 } } } });
    await expect(fetchLeetCode("anyone", NOW)).rejects.toMatchObject({ code: "CODING_PROFILE_UNAVAILABLE" });
  });
});

describe("fetchCodeforces", () => {
  it("combines info, rating history, and submissions into facts", async () => {
    const t = Math.floor(NOW.getTime() / 1_000);
    respond(
      { body: { status: "OK", result: [{ handle: "Priya_CF", rating: 1420, maxRating: 1480, rank: "specialist", maxRank: "specialist", registrationTimeSeconds: t - 900 * 86_400 }] } },
      { body: { status: "OK", result: [{ ratingUpdateTimeSeconds: t - 40 * 86_400 }, { ratingUpdateTimeSeconds: t - 10 * 86_400 }] } },
      { body: { status: "OK", result: [{ verdict: "OK", creationTimeSeconds: t - 5 * 86_400, problem: { contestId: 1, index: "A", rating: 1000, tags: ["implementation"] } }] } },
    );
    const facts = await fetchCodeforces("priya_cf", NOW);
    expect(codeforcesFactsSchema.parse(facts)).toEqual(facts);
    expect(facts).toMatchObject({ handle: "Priya_CF", rating: 1420, contests: 2, solved: 1 });
  });

  it("maps 'not found' to 404 and other failures to 503", async () => {
    respond({ status: 400, body: { status: "FAILED", comment: "handles: User with handle ghost not found" } });
    await expect(fetchCodeforces("ghost", NOW)).rejects.toMatchObject({ code: "CODING_PROFILE_NOT_FOUND" });
    respond({ status: 400, body: { status: "FAILED", comment: "Call limit exceeded" } });
    await expect(fetchCodeforces("busy", NOW)).rejects.toMatchObject({ code: "CODING_PROFILE_UNAVAILABLE" });
  });
});
