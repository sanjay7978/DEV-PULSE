import { ImageResponse } from "next/og";
import { getStoredReport } from "@/lib/analysis-cache";
import { buildConstellation } from "@/lib/constellation";
import { devCard } from "@/lib/dev-card";
import { avatarDataUrl, CARD_PREVIEW_SIZE, DevCardPreview } from "@/lib/dev-card-image";
import { githubUsernameSchema } from "@/lib/schemas";
import { decodeParam } from "@/lib/route-param";

export const runtime = "nodejs";
export const alt = "A DevPulse developer card: score, stats and rarity from public GitHub code";
export const size = CARD_PREVIEW_SIZE;
export const contentType = "image/png";

export default async function OpenGraphImage({ params }: { params: Promise<{ username: string }> }) {
  const parsed = githubUsernameSchema.safeParse(decodeParam((await params).username));
  const report = parsed.success ? await getStoredReport(parsed.data) : null;
  if (!report) {
    return new ImageResponse(
      (
        <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#0d1117", color: "#e6edf3", fontSize: 56, fontFamily: "sans-serif" }}>
          DevPulse developer card
        </div>
      ),
      size,
    );
  }
  const avatar = await avatarDataUrl(report.profile.avatarUrl);
  return new ImageResponse(<DevCardPreview card={devCard(report)} sky={buildConstellation(report, { width: 640, height: 360 })} avatar={avatar} />, size);
}
