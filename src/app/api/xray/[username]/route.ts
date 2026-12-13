import { z } from "zod";
import { getStoredReport } from "@/lib/analysis-cache";
import { errorResponse, jsonError } from "@/lib/api";
import { withRequestLogging } from "@/lib/logger";
import { githubUsernameSchema } from "@/lib/schemas";
import { resolveXray, xrayResponse } from "@/services/xray";
import { decodeParam } from "@/lib/route-param";

export const runtime = "nodejs";

const querySchema = z.object({ repo: z.string().trim().min(1).max(100).regex(/^[\w.-]+$/, "Invalid repository name") });

/**
 * Repo X-ray: one repo's architecture diagram, drawn from its file tree.
 * Public, like report pages. Only repos in the stored report can be read,
 * so this never scans arbitrary repositories.
 */
export const GET = withRequestLogging<{ params: Promise<{ username: string }> }>("xray", async (request, log, { params }) => {
  try {
    const username = githubUsernameSchema.parse(decodeParam((await params).username));
    const query = querySchema.parse({ repo: new URL(request.url).searchParams.get("repo") });
    const report = await getStoredReport(username);
    if (!report) return jsonError("REPORT_NOT_FOUND", `No report for @${username} yet`, 404);

    const { xray, cached } = await resolveXray(report, query.repo, log);
    log.info("xray", { cached, boxes: xray.xray.boxes.length, files: xray.xray.files });
    return Response.json(xrayResponse(report, query.repo, xray), {
      headers: { "Cache-Control": "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400" },
    });
  } catch (error) {
    return errorResponse(error, log);
  }
});
