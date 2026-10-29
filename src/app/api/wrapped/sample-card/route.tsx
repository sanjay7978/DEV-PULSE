import { ImageResponse } from "next/og";
import demoReport from "@/demo/demo-report.json";
import { analysisResultSchema } from "@/lib/schemas";
import { wrappedStats } from "@/lib/wrapped";
import { STORY_SIZE, WrappedStoryCard } from "@/lib/wrapped-card";

export const runtime = "nodejs";
// The landing page's sample report is static, so its card is too.
export const dynamic = "force-static";

/** The Wrapped share card for the landing page's sample report. */
export function GET() {
  const report = analysisResultSchema.parse(demoReport);
  return new ImageResponse(<WrappedStoryCard stats={wrappedStats(report)} />, STORY_SIZE);
}
