import { ImageResponse } from "next/og";
import { getStoredReport } from "@/lib/analysis-cache";
import { errorResponse, jsonError } from "@/lib/api";
import { buildConstellation } from "@/lib/constellation";
import { devCard } from "@/lib/dev-card";
import { avatarDataUrl, CARD_SIZE, DevCardImage } from "@/lib/dev-card-image";
import { withRequestLogging } from "@/lib/logger";
import { githubUsernameSchema } from "@/lib/schemas";
import { decodeParam } from "@/lib/route-param";

export const runtime = "nodejs";

/**
 * The developer card as a 1080×1512 PNG, behind "Download". Reads only the
 * stored report, so it costs no GitHub or AI quota; the edge cache keeps it
 * for an hour.
 */
export const GET = withRequestLogging<{ params: Promise<{ username: string }> }>("dev_card", async (_request, log, { params }) => {
  try {
    const parsed = githubUsernameSchema.safeParse(decodeParam((await params).username));
    if (!parsed.success) return jsonError("VALIDATION_ERROR", "That isn't a valid GitHub username.", 400);
    const report = await getStoredReport(parsed.data);
    if (!report) return jsonError("REPORT_NOT_FOUND", "There's no report for this user yet.", 404);

    const avatar = await avatarDataUrl(report.profile.avatarUrl);
    return new ImageResponse(<DevCardImage card={devCard(report)} sky={buildConstellation(report, CARD_SKY)} avatar={avatar} />, {
      ...CARD_SIZE,
      headers: {
        "Cache-Control": "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400",
        "Content-Disposition": `inline; filename="devpulse-card-${report.profile.username.toLowerCase()}.png"`,
      },
    });
  } catch (error) {
    return errorResponse(error, log);
  }
});

const CARD_SKY = { width: 640, height: 360 };
