import { getStoredReport } from "@/lib/analysis-cache";
import { withRequestLogging } from "@/lib/logger";
import { isReadmeCardKind, placeholderCard, readmeCardData, renderReadmeCard, type ReadmeCardTheme } from "@/lib/readme-cards";
import { githubUsernameSchema } from "@/lib/schemas";
import { decodeParam } from "@/lib/route-param";

export const runtime = "nodejs";

const HEADERS = {
  "Content-Type": "image/svg+xml; charset=utf-8",
  // The edge cache absorbs README traffic: at most one DB read per card per hour per region.
  "Cache-Control": "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400",
  // SVGs can carry scripts; these never do, and the CSP makes sure nothing runs if opened directly.
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
  "X-Content-Type-Options": "nosniff",
};

/**
 * README cards for GitHub profiles: GET /api/readme/<username>/<stats|streak|skills>.svg?theme=dark|light|transparent.
 * Reads only stored reports and never starts an analysis, so it costs no
 * GitHub or AI quota. Unknown users get a placeholder card (200, so README
 * images never break); an unknown card is a 404. The retired "badges" card is
 * still embedded in people's READMEs, so its URL serves the stats card.
 */
export const GET = withRequestLogging<{ params: Promise<{ username: string; card: string }> }>("readme_card", async (request, log, { params }) => {
  const { username: rawUsername, card: rawCard } = await params;
  const requested = decodeParam(rawCard).replace(/\.svg$/i, "");
  const kind = requested === "badges" ? "stats" : requested;
  if (!isReadmeCardKind(kind)) return new Response("Unknown card", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  const themeParam = new URL(request.url).searchParams.get("theme");
  const theme: ReadmeCardTheme = themeParam === "light" || themeParam === "transparent" ? themeParam : "dark";

  const parsed = githubUsernameSchema.safeParse(decodeParam(rawUsername));
  if (!parsed.success) return new Response(placeholderCard(kind, "unknown", theme), { status: 400, headers: HEADERS });
  const username = parsed.data;

  let report = null;
  try {
    report = await getStoredReport(username);
  } catch (error) {
    // Serve the placeholder rather than a broken image, but don't let the edge cache keep it.
    log.error("readme_card_lookup_failed", { username, error });
    return new Response(placeholderCard(kind, username, theme), { headers: { ...HEADERS, "Cache-Control": "no-store" } });
  }
  if (!report) return new Response(placeholderCard(kind, username, theme), { headers: HEADERS });
  return new Response(renderReadmeCard(kind, readmeCardData(report), theme), { headers: HEADERS });
});
