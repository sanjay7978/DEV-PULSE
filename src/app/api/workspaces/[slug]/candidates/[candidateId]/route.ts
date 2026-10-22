import { errorResponse, readJsonBody } from "@/lib/api";
import { candidateInputSchema } from "@/lib/hire-schemas";
import { deleteCandidate, updateCandidate } from "@/lib/hiring";
import { withRequestLogging } from "@/lib/logger";
import { requireWorkspaceApi } from "@/lib/workspace";

export const runtime = "nodejs";

type Context = { params: Promise<{ slug: string; candidateId: string }> };

export const PATCH = withRequestLogging<Context>("candidate", async (request, log, { params }) => {
  try {
    const { slug, candidateId } = await params;
    const ctx = await requireWorkspaceApi(request, slug);
    const input = candidateInputSchema.parse(await readJsonBody(request));
    await updateCandidate(ctx, candidateId, input);
    log.info("candidate_updated", { userId: ctx.user.userId, slug: ctx.org.slug, candidateId });
    return new Response(null, { status: 204 });
  } catch (error) {
    return errorResponse(error, log);
  }
});

/** Permanently deletes a candidate with their applications, notes and activity (admins). */
export const DELETE = withRequestLogging<Context>("candidate", async (request, log, { params }) => {
  try {
    const { slug, candidateId } = await params;
    const ctx = await requireWorkspaceApi(request, slug, "admin");
    await deleteCandidate(ctx, candidateId);
    log.info("candidate_deleted", { userId: ctx.user.userId, slug: ctx.org.slug, candidateId });
    return new Response(null, { status: 204 });
  } catch (error) {
    return errorResponse(error, log);
  }
});
