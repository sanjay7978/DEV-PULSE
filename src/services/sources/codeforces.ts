import { z } from "zod";
import { type CodeforcesFacts, summarizeCodeforcesSubmissions } from "@/engine/competitive";
import { fetchJson, notFound, unavailable } from "@/services/sources/http";

/** Codeforces' official public API: three requests per profile (info, rating history, submissions), cached for a day. */

const API = "https://codeforces.com/api";
/** Enough for nearly everyone; the most prolific accounts are truncated to their latest submissions. */
const MAX_SUBMISSIONS = 10_000;

const envelope = <T extends z.ZodTypeAny>(result: T) =>
  z.discriminatedUnion("status", [z.object({ status: z.literal("OK"), result }), z.object({ status: z.literal("FAILED"), comment: z.string().default("") })]);

const infoSchema = envelope(
  z.array(
    z.object({
      handle: z.string(),
      rating: z.number().int().optional(),
      maxRating: z.number().int().optional(),
      rank: z.string().optional(),
      maxRank: z.string().optional(),
      registrationTimeSeconds: z.number().int(),
    }),
  ).min(1),
);
const ratingSchema = envelope(z.array(z.object({ ratingUpdateTimeSeconds: z.number().int() })));
const statusSchema = envelope(
  z.array(
    z.object({
      verdict: z.string().optional(),
      creationTimeSeconds: z.number().int(),
      problem: z.object({ contestId: z.number().int().optional(), problemsetName: z.string().optional(), index: z.string(), rating: z.number().int().optional(), tags: z.array(z.string()).default([]) }),
    }),
  ),
);

async function call<T extends z.ZodTypeAny>(path: string, schema: T, handle: string): Promise<Extract<z.infer<T>, { status: "OK" }>["result"]> {
  const { body } = await fetchJson(`${API}/${path}`, "Codeforces");
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw unavailable("Codeforces");
  if (parsed.data.status === "FAILED") {
    if (/not found/i.test(parsed.data.comment)) throw notFound("Codeforces", handle);
    throw unavailable("Codeforces");
  }
  return parsed.data.result;
}

const iso = (seconds: number) => new Date(seconds * 1_000).toISOString();

export async function fetchCodeforces(handle: string, now = new Date()): Promise<CodeforcesFacts> {
  const encoded = encodeURIComponent(handle);
  // Sequential on purpose: Codeforces limits how fast one client may call its API.
  const [info] = await call(`user.info?handles=${encoded}`, infoSchema, handle);
  const ratings = await call(`user.rating?handle=${encoded}`, ratingSchema, handle);
  const submissions = await call(`user.status?handle=${encoded}&from=1&count=${MAX_SUBMISSIONS}`, statusSchema, handle);
  const last = ratings.at(-1);

  return {
    platform: "codeforces",
    handle: info.handle,
    rating: info.rating ?? null,
    maxRating: info.maxRating ?? null,
    rank: info.rank ?? null,
    maxRank: info.maxRank ?? null,
    registeredAt: iso(info.registrationTimeSeconds),
    contests: ratings.length,
    lastContestAt: last ? iso(last.ratingUpdateTimeSeconds) : null,
    ...summarizeCodeforcesSubmissions(submissions, now),
    fetchedAt: now.toISOString(),
  };
}
