import { errorResponse } from "@/lib/api";
import { withRequestLogging } from "@/lib/logger";
import { getScoreHistory } from "@/lib/score-history";
import { githubUsernameSchema, type ScoreHistory } from "@/lib/schemas";
import { decodeParam } from "@/lib/route-param";

export const runtime = "nodejs";

/** Public score history for a profile (reports are public too). Briefly edge-cached. */
export const GET = withRequestLogging<{ params: Promise<{ username: string }> }>("score-history", async (_request, log, { params }) => {
  try {
    const username = githubUsernameSchema.parse(decodeParam((await params).username)).toLowerCase();
    const body: ScoreHistory = { username, snapshots: await getScoreHistory(username) };
    return Response.json(body, { headers: { "Cache-Control": "public, max-age=0, s-maxage=300, stale-while-revalidate=3600" } });
  } catch (error) {
    return errorResponse(error, log);
  }
});
