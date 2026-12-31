import { isRoleId, ROLE_PRESETS, scoreForRole } from "@/engine/roles";
import { getStoredReport } from "@/lib/analysis-cache";
import { partialCaption } from "@/lib/partial-score";
import { type BadgeComponent, renderBadge } from "@/lib/badge";
import { withRequestLogging } from "@/lib/logger";
import { githubUsernameSchema } from "@/lib/schemas";
import { decodeParam } from "@/lib/route-param";

export const runtime = "nodejs";

const HEADERS = {
  "Content-Type": "image/svg+xml; charset=utf-8",
  // The edge cache absorbs README traffic: at most one DB read per username per hour per region.
  "Cache-Control": "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400",
  // SVGs can carry scripts; this one never does, and the CSP makes sure nothing runs if opened directly.
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
  "X-Content-Type-Options": "nosniff",
};

/**
 * Public score badge for READMEs: GET /api/badge/<username>?style=flat|card&theme=light|dark&role=<role>.
 * Reads only stored reports and never starts an analysis, so it costs no
 * GitHub or LLM quota. Unknown or unanalyzed users get a "not analyzed" badge
 * (200, so README images never break).
 */
export const GET = withRequestLogging<{ params: Promise<{ username: string }> }>("badge", async (request, log, { params }) => {
  const { searchParams } = new URL(request.url);
  const style = searchParams.get("style") === "card" ? "card" : "flat";
  const theme = searchParams.get("theme") === "dark" ? "dark" : "light";
  const roleParam = searchParams.get("role");
  const role = isRoleId(roleParam) && roleParam !== "general" ? roleParam : null;

  const parsed = githubUsernameSchema.safeParse(decodeParam((await params).username).replace(/\.svg$/i, ""));
  if (!parsed.success) {
    return new Response(renderBadge({ username: "unknown", score: null, style, theme }), { status: 400, headers: HEADERS });
  }
  const username = parsed.data;

  let report = null;
  try {
    report = await getStoredReport(username);
  } catch (error) {
    // Serve the placeholder rather than a broken image, but don't let the edge cache keep it.
    log.error("badge_lookup_failed", { username, error });
    return new Response(renderBadge({ username, score: null, style, theme }), { headers: { ...HEADERS, "Cache-Control": "no-store" } });
  }

  if (!report) return new Response(renderBadge({ username, score: null, style, theme }), { headers: HEADERS });

  let score = report.score;
  let components: BadgeComponent[] = report.scoring.categories;
  if (role) {
    const weighted = scoreForRole({ categories: report.scoring.categories, skillCoverage: report.skillCoverage }, role);
    score = weighted.score;
    components = weighted.components;
  }

  const svg = renderBadge({
    username: report.profile.username,
    score,
    components,
    caption: partialCaption(report.partial),
    roleLabel: role ? ROLE_PRESETS[role].label : undefined,
    style,
    theme,
  });
  return new Response(svg, { headers: HEADERS });
});
