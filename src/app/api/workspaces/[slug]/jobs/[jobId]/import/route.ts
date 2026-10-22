import { errorResponse, readJsonBody } from "@/lib/api";
import { type ImportResponse, importRequestSchema, importResponseSchema } from "@/lib/hire-schemas";
import { importToJob } from "@/lib/hiring";
import { withRequestLogging } from "@/lib/logger";
import { requireWorkspaceApi } from "@/lib/workspace";

export const runtime = "nodejs";

/** Adds GitHub usernames (from a shortlist) to this job, creating candidates as needed. */
export const POST = withRequestLogging<{ params: Promise<{ slug: string; jobId: string }> }>("job-import", async (request, log, { params }) => {
  try {
    const { slug, jobId } = await params;
    const ctx = await requireWorkspaceApi(request, slug);
    const { usernames } = importRequestSchema.parse(await readJsonBody(request));
    const result = await importToJob(ctx, jobId, usernames);
    log.info("job_import", { userId: ctx.user.userId, slug: ctx.org.slug, jobId, ...result });
    const body: ImportResponse = importResponseSchema.parse(result);
    return Response.json(body);
  } catch (error) {
    return errorResponse(error, log);
  }
});
