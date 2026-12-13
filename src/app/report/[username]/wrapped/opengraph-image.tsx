import { ImageResponse } from "next/og";
import { getStoredReport } from "@/lib/analysis-cache";
import { githubUsernameSchema } from "@/lib/schemas";
import { wrappedStats } from "@/lib/wrapped";
import { PREVIEW_SIZE, WrappedPreviewCard } from "@/lib/wrapped-card";
import { decodeParam } from "@/lib/route-param";

export const runtime = "nodejs";
export const alt = "DevPulse Wrapped: a developer's year in code";
export const size = PREVIEW_SIZE;
export const contentType = "image/png";

export default async function OpenGraphImage({ params }: { params: Promise<{ username: string }> }) {
  const parsed = githubUsernameSchema.safeParse(decodeParam((await params).username));
  const report = parsed.success ? await getStoredReport(parsed.data) : null;
  if (!report) {
    return new ImageResponse(
      (
        <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#0e1013", color: "#ebeae6", fontSize: 56, fontFamily: "sans-serif" }}>
          DevPulse Wrapped
        </div>
      ),
      size,
    );
  }
  return new ImageResponse(<WrappedPreviewCard stats={wrappedStats(report)} />, size);
}
