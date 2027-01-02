import { ImageResponse } from "next/og";
import demoReport from "@/demo/demo-report";
import { avatarDataUrl } from "@/lib/dev-card-image";
import { analysisResultSchema } from "@/lib/schemas";
import { shareFonts } from "@/lib/share-fonts";
import { wrappedStats } from "@/lib/wrapped";
import { STORY_SIZE, WrappedStoryCard } from "@/lib/wrapped-card";

export const runtime = "nodejs";
// The landing page's sample report is static, so its card is too.
export const dynamic = "force-static";

/** The Wrapped share card for the landing page's sample report. */
export async function GET() {
  const report = analysisResultSchema.parse(demoReport);
  const [fonts, avatar] = await Promise.all([shareFonts(), avatarDataUrl(report.profile.avatarUrl)]);
  return new ImageResponse(<WrappedStoryCard stats={wrappedStats(report)} avatar={avatar} />, { ...STORY_SIZE, fonts });
}
