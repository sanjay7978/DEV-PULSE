import { errorResponse, readJsonBody } from "@/lib/api";
import { addApplicationRequestSchema } from "@/lib/hire-schemas";
import { addApplication } from "@/lib/hiring";
import { withRequestLogging } from "@/lib/logger";
import { requireWorkspaceApi } from "@/lib/workspace";

export const runtime = "nodejs";

/** Adds an existing workspace candidate to this job's Applied column. */
export const POST = withRequestLogging<{ params: Promise<{ slug: string; jobId: string }> }>("job-applications", async (request, log, { params }) => {
  try {
    const { slug, jobId } = await params;
    const ctx = await requireWorkspaceApi(request, slug);
    const { candidateId } = addApplicationRequestSchema.parse(await readJsonBody(request));
    await addApplication(ctx, jobId, candidateId);
    log.info("application_added", { userId: ctx.user.userId, slug: ctx.org.slug, jobId, candidateId });
    return new Response(null, { status: 201 });
  } catch (error) {
    return errorResponse(error, log);
  }
});
