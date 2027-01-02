import { ImageResponse } from "next/og";
import { getStoredReport } from "@/lib/analysis-cache";
import { errorResponse, jsonError } from "@/lib/api";
import { avatarDataUrl } from "@/lib/dev-card-image";
import { withRequestLogging } from "@/lib/logger";
import { githubUsernameSchema } from "@/lib/schemas";
import { shareFonts } from "@/lib/share-fonts";
import { wrappedStats } from "@/lib/wrapped";
import { STORY_SIZE, WrappedStoryCard } from "@/lib/wrapped-card";
import { decodeParam } from "@/lib/route-param";

export const runtime = "nodejs";

/**
 * The Wrapped share card as a 1080×1920 PNG (story size), behind "Download
 * image". Reads only the stored report, so it costs no GitHub or AI quota;
 * the edge cache keeps it for an hour.
 */
export const GET = withRequestLogging<{ params: Promise<{ username: string }> }>("wrapped_card", async (_request, log, { params }) => {
  try {
    const parsed = githubUsernameSchema.safeParse(decodeParam((await params).username));
    if (!parsed.success) return jsonError("VALIDATION_ERROR", "That isn't a valid GitHub username.", 400);
    const report = await getStoredReport(parsed.data);
    if (!report) return jsonError("REPORT_NOT_FOUND", "There's no report for this user yet.", 404);

    const [fonts, avatar] = await Promise.all([shareFonts(), avatarDataUrl(report.profile.avatarUrl)]);
    return new ImageResponse(<WrappedStoryCard stats={wrappedStats(report)} avatar={avatar} />, {
      ...STORY_SIZE,
      fonts,
      headers: {
        "Cache-Control": "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400",
        "Content-Disposition": `inline; filename="devpulse-year-${report.profile.username.toLowerCase()}.png"`,
      },
    });
  } catch (error) {
    return errorResponse(error, log);
  }
});
