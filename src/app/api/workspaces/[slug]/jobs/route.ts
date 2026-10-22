import { errorResponse, readJsonBody } from "@/lib/api";
import { type JobResponse, jobInputSchema, jobResponseSchema } from "@/lib/hire-schemas";
import { createJob } from "@/lib/hiring";
import { withRequestLogging } from "@/lib/logger";
import { requireWorkspaceApi } from "@/lib/workspace";

export const runtime = "nodejs";
// Saving a job can extract its requirements with the LLM.
export const maxDuration = 60;

export const POST = withRequestLogging<{ params: Promise<{ slug: string }> }>("jobs", async (request, log, { params }) => {
  try {
    const ctx = await requireWorkspaceApi(request, (await params).slug);
    const input = jobInputSchema.parse(await readJsonBody(request));
    const job = await createJob(ctx, input, log);
    log.info("job_created", { userId: ctx.user.userId, slug: ctx.org.slug, jobId: job.id, hasRequirements: job.requirementsNote === null && input.description !== null });
    const body: JobResponse = jobResponseSchema.parse(job);
    return Response.json(body, { status: 201 });
  } catch (error) {
    return errorResponse(error, log);
  }
});
