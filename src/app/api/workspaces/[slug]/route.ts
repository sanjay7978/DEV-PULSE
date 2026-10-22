import { errorResponse, readJsonBody } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { deleteWorkspaceRequestSchema, updateWorkspaceRequestSchema, type WorkspaceResponse, workspaceResponseSchema } from "@/lib/hire-schemas";
import { withRequestLogging } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { requireWorkspaceApi } from "@/lib/workspace";

export const runtime = "nodejs";

type Context = { params: Promise<{ slug: string }> };

/** Renames the workspace (admins). The slug, and so every link, stays the same. */
export const PATCH = withRequestLogging<Context>("workspace", async (request, log, { params }) => {
  try {
    const { org, user } = await requireWorkspaceApi(request, (await params).slug, "admin");
    const { name } = updateWorkspaceRequestSchema.parse(await readJsonBody(request));
    const updated = await prisma.organization.update({ where: { id: org.id }, data: { name }, select: { slug: true, name: true } });
    log.info("workspace_renamed", { userId: user.userId, slug: org.slug });
    const body: WorkspaceResponse = workspaceResponseSchema.parse(updated);
    return Response.json(body);
  } catch (error) {
    return errorResponse(error, log);
  }
});

/** Deletes the workspace and everything in it (owners). The body must repeat the slug. */
export const DELETE = withRequestLogging<Context>("workspace", async (request, log, { params }) => {
  try {
    const { org, user } = await requireWorkspaceApi(request, (await params).slug, "owner");
    const { confirmSlug } = deleteWorkspaceRequestSchema.parse(await readJsonBody(request));
    if (confirmSlug !== org.slug) throw new AppError(`Type "${org.slug}" to confirm`, 400, "VALIDATION_ERROR");
    await prisma.organization.delete({ where: { id: org.id } });
    log.info("workspace_deleted", { userId: user.userId, slug: org.slug });
    return new Response(null, { status: 204 });
  } catch (error) {
    return errorResponse(error, log);
  }
});
