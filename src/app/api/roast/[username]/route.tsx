import { ImageResponse } from "next/og";
import { getStoredReport } from "@/lib/analysis-cache";
import { errorResponse, jsonError } from "@/lib/api";
import { withRequestLogging } from "@/lib/logger";
import { lineFor } from "@/lib/roast";
import { ROAST_CARD_SIZE, RoastCard } from "@/lib/roast-card";
import { githubUsernameSchema } from "@/lib/schemas";
import { decodeParam } from "@/lib/route-param";

export const runtime = "nodejs";

/**
 * One Roast or toast line as a 1200×630 PNG, the share page's preview image.
 * Reads only the stored report (no GitHub or AI quota); `mode` and `n` are
 * clamped like the share page. Edge-cached for an hour.
 */
export const GET = withRequestLogging<{ params: Promise<{ username: string }> }>("roast_card", async (request, log, { params }) => {
  try {
    const parsed = githubUsernameSchema.safeParse(decodeParam((await params).username));
    if (!parsed.success) return jsonError("VALIDATION_ERROR", "That isn't a valid GitHub username.", 400);
    const report = await getStoredReport(parsed.data);
    if (!report) return jsonError("REPORT_NOT_FOUND", "There's no report for this user yet.", 404);

    const query = new URL(request.url).searchParams;
    const { line } = lineFor(report, query.get("mode"), query.get("n") ?? undefined);
    return new ImageResponse(<RoastCard line={line} username={report.profile.username} />, {
      ...ROAST_CARD_SIZE,
      headers: { "Cache-Control": "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400" },
    });
  } catch (error) {
    return errorResponse(error, log);
  }
});
