import { z } from "zod";
import { type LeetCodeFacts, summarizeCalendar } from "@/engine/competitive";
import { fetchJson, notFound, unavailable } from "@/services/sources/http";

/**
 * LeetCode has no official public API. This uses the GraphQL endpoint its
 * own profile pages call, for public profile data only; the UI labels it as
 * an unofficial source. One request per profile, cached for a day.
 */

const ENDPOINT = "https://leetcode.com/graphql";

const QUERY = `query devpulseProfile($username: String!, $year: Int!, $lastYear: Int!) {
  matchedUser(username: $username) {
    username
    submitStatsGlobal { acSubmissionNum { difficulty count } }
    languageProblemCount { languageName problemsSolved }
    tagProblemCounts {
      advanced { tagName problemsSolved }
      intermediate { tagName problemsSolved }
      fundamental { tagName problemsSolved }
    }
    thisYear: userCalendar(year: $year) { submissionCalendar }
    lastYear: userCalendar(year: $lastYear) { submissionCalendar }
  }
  userContestRanking(username: $username) { attendedContestsCount rating topPercentage }
}`;

const tagList = z.array(z.object({ tagName: z.string(), problemsSolved: z.number().int().min(0) })).nullish().transform((value) => value ?? []);
const calendar = z.object({ submissionCalendar: z.string() }).nullable();

const responseSchema = z.object({
  data: z
    .object({
      matchedUser: z
        .object({
          username: z.string(),
          submitStatsGlobal: z.object({ acSubmissionNum: z.array(z.object({ difficulty: z.string(), count: z.number().int().min(0) })) }),
          languageProblemCount: z.array(z.object({ languageName: z.string(), problemsSolved: z.number().int().min(0) })).nullish().transform((value) => value ?? []),
          tagProblemCounts: z.object({ advanced: tagList, intermediate: tagList, fundamental: tagList }),
          thisYear: calendar,
          lastYear: calendar,
        })
        .nullable(),
      userContestRanking: z.object({ attendedContestsCount: z.number().int().min(0), rating: z.number(), topPercentage: z.number().nullable() }).nullable(),
    })
    .nullable(),
});

const calendarSchema = z.record(z.string(), z.number());

function parseCalendar(value: { submissionCalendar: string } | null): Record<string, number> {
  if (!value) return {};
  try {
    const parsed = calendarSchema.safeParse(JSON.parse(value.submissionCalendar));
    return parsed.success ? parsed.data : {};
  } catch {
    return {};
  }
}

export async function fetchLeetCode(handle: string, now = new Date()): Promise<LeetCodeFacts> {
  const year = now.getUTCFullYear();
  const { body } = await fetchJson(ENDPOINT, "LeetCode", {
    method: "POST",
    headers: { "Content-Type": "application/json", Referer: "https://leetcode.com" },
    body: JSON.stringify({ query: QUERY, variables: { username: handle, year, lastYear: year - 1 } }),
  });
  const parsed = responseSchema.safeParse(body);
  if (!parsed.success || !parsed.data.data) throw unavailable("LeetCode");
  const { matchedUser: user, userContestRanking: contest } = parsed.data.data;
  if (!user) throw notFound("LeetCode", handle);

  const solved = Object.fromEntries(user.submitStatsGlobal.acSubmissionNum.map((row) => [row.difficulty.toLowerCase(), row.count]));
  const topics = [...user.tagProblemCounts.fundamental, ...user.tagProblemCounts.intermediate, ...user.tagProblemCounts.advanced]
    .filter((tag) => tag.problemsSolved > 0)
    .map((tag) => ({ name: tag.tagName, solved: tag.problemsSolved }))
    .sort((a, b) => b.solved - a.solved || a.name.localeCompare(b.name));

  return {
    platform: "leetcode",
    handle: user.username,
    solved: { easy: solved.easy ?? 0, medium: solved.medium ?? 0, hard: solved.hard ?? 0 },
    topics,
    languages: user.languageProblemCount
      .filter((language) => language.problemsSolved > 0)
      .map((language) => ({ name: language.languageName, solved: language.problemsSolved }))
      .sort((a, b) => b.solved - a.solved),
    contest: contest && contest.attendedContestsCount > 0 ? { rating: Math.round(contest.rating), attended: contest.attendedContestsCount, topPercentage: contest.topPercentage } : null,
    activity: summarizeCalendar({ ...parseCalendar(user.lastYear), ...parseCalendar(user.thisYear) }, now),
    fetchedAt: now.toISOString(),
  };
}
