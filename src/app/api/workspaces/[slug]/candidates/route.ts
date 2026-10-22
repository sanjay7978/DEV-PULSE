import { errorResponse, readJsonBody } from "@/lib/api";
import { type CandidateResponse, candidateResponseSchema, createCandidateRequestSchema } from "@/lib/hire-schemas";
import { createCandidate } from "@/lib/hiring";
import { withRequestLogging } from "@/lib/logger";
import { requireWorkspaceApi } from "@/lib/workspace";

export const runtime = "nodejs";

/** Adds a candidate (optionally straight into a job). A known GitHub username reuses the existing candidate. */
export const POST = withRequestLogging<{ params: Promise<{ slug: string }> }>("candidates", async (request, log, { params }) => {
  try {
    const ctx = await requireWorkspaceApi(request, (await params).slug);
    const { jobId, ...input } = createCandidateRequestSchema.parse(await readJsonBody(request));
    const candidate = await createCandidate(ctx, input, jobId);
    log.info("candidate_added", { userId: ctx.user.userId, slug: ctx.org.slug, candidateId: candidate.id, existing: candidate.existing, jobId: jobId ?? null });
    const body: CandidateResponse = candidateResponseSchema.parse(candidate);
    return Response.json(body, { status: candidate.existing ? 200 : 201 });
  } catch (error) {
    return errorResponse(error, log);
  }
});
