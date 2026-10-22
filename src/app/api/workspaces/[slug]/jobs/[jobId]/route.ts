import { errorResponse, readJsonBody } from "@/lib/api";
import { type JobResponse, jobInputSchema, jobResponseSchema } from "@/lib/hire-schemas";
import { deleteJob, updateJob } from "@/lib/hiring";
import { withRequestLogging } from "@/lib/logger";
import { requireWorkspaceApi } from "@/lib/workspace";

export const runtime = "nodejs";
export const maxDuration = 60;

type Context = { params: Promise<{ slug: string; jobId: string }> };

export const PATCH = withRequestLogging<Context>("job", async (request, log, { params }) => {
  try {
    const { slug, jobId } = await params;
    const ctx = await requireWorkspaceApi(request, slug);
    const input = jobInputSchema.parse(await readJsonBody(request));
    const job = await updateJob(ctx, jobId, input, log);
    log.info("job_updated", { userId: ctx.user.userId, slug: ctx.org.slug, jobId });
    const body: JobResponse = jobResponseSchema.parse(job);
    return Response.json(body);
  } catch (error) {
    return errorResponse(error, log);
  }
});

/** Deletes a job and its pipeline (admins). Candidates stay in the workspace. */
export const DELETE = withRequestLogging<Context>("job", async (request, log, { params }) => {
  try {
    const { slug, jobId } = await params;
    const ctx = await requireWorkspaceApi(request, slug, "admin");
    await deleteJob(ctx, jobId);
    log.info("job_deleted", { userId: ctx.user.userId, slug: ctx.org.slug, jobId });
    return new Response(null, { status: 204 });
  } catch (error) {
    return errorResponse(error, log);
  }
});
