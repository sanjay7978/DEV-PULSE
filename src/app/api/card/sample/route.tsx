import { ImageResponse } from "next/og";
import demoReport from "@/demo/demo-report.json";
import { buildConstellation } from "@/lib/constellation";
import { devCard } from "@/lib/dev-card";
import { avatarDataUrl, CARD_SIZE, DevCardImage } from "@/lib/dev-card-image";
import { analysisResultSchema } from "@/lib/schemas";

export const runtime = "nodejs";
// The landing page's sample report is static, so its card is too.
export const dynamic = "force-static";

/** The developer card for the landing page's sample report. */
export async function GET() {
  const report = analysisResultSchema.parse(demoReport);
  const avatar = await avatarDataUrl(report.profile.avatarUrl);
  return new ImageResponse(<DevCardImage card={devCard(report)} sky={buildConstellation(report, { width: 640, height: 360 })} avatar={avatar} />, CARD_SIZE);
}
