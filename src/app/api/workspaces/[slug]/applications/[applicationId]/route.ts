import { errorResponse, readJsonBody } from "@/lib/api";
import { moveApplicationRequestSchema } from "@/lib/hire-schemas";
import { moveApplication, removeApplication } from "@/lib/hiring";
import { withRequestLogging } from "@/lib/logger";
import { requireWorkspaceApi } from "@/lib/workspace";

export const runtime = "nodejs";

type Context = { params: Promise<{ slug: string; applicationId: string }> };

/** Moves a card: to a stage, and optionally to a position within it. */
export const PATCH = withRequestLogging<Context>("application", async (request, log, { params }) => {
  try {
    const { slug, applicationId } = await params;
    const ctx = await requireWorkspaceApi(request, slug);
    const move = moveApplicationRequestSchema.parse(await readJsonBody(request));
    await moveApplication(ctx, applicationId, move);
    log.info("application_moved", { userId: ctx.user.userId, slug: ctx.org.slug, applicationId, stage: move.stage });
    return new Response(null, { status: 204 });
  } catch (error) {
    return errorResponse(error, log);
  }
});

/** Takes the candidate out of this job (the candidate stays in the workspace). */
export const DELETE = withRequestLogging<Context>("application", async (request, log, { params }) => {
  try {
    const { slug, applicationId } = await params;
    const ctx = await requireWorkspaceApi(request, slug);
    await removeApplication(ctx, applicationId);
    log.info("application_removed", { userId: ctx.user.userId, slug: ctx.org.slug, applicationId });
    return new Response(null, { status: 204 });
  } catch (error) {
    return errorResponse(error, log);
  }
});
