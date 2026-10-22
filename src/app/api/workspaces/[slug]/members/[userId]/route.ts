import { errorResponse, readJsonBody } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { updateMemberRequestSchema } from "@/lib/hire-schemas";
import { withRequestLogging } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { countOwners, requireWorkspaceApi, type WorkspaceContext } from "@/lib/workspace";
import { canChangeRole, canLeave, canRemoveMember, keepsAnOwner } from "@/lib/workspace-rules";

export const runtime = "nodejs";

type Context = { params: Promise<{ slug: string; userId: string }> };

async function findTarget(ctx: WorkspaceContext, userId: string) {
  const target = await prisma.membership.findUnique({
    where: { organizationId_userId: { organizationId: ctx.org.id, userId } },
    select: { userId: true, role: true },
  });
  if (!target) throw new AppError("Member not found", 404, "NOT_FOUND");
  return target;
}

/** Changes a member's role (owners, never their own). */
export const PATCH = withRequestLogging<Context>("workspace-member", async (request, log, { params }) => {
  try {
    const { slug, userId } = await params;
    const ctx = await requireWorkspaceApi(request, slug);
    const { role } = updateMemberRequestSchema.parse(await readJsonBody(request));
    const target = await findTarget(ctx, userId);
    if (!canChangeRole(ctx.role, { isSelf: target.userId === ctx.user.userId })) throw new AppError("Only owners can change other members' roles", 403, "FORBIDDEN");
    if (!keepsAnOwner(target.role, role, await countOwners(ctx.org.id))) throw new AppError("A workspace needs at least one owner", 409, "CONFLICT");

    await prisma.membership.update({ where: { organizationId_userId: { organizationId: ctx.org.id, userId } }, data: { role } });
    log.info("member_role_changed", { userId: ctx.user.userId, slug: ctx.org.slug, targetUserId: userId, role });
    return Response.json({ userId, role });
  } catch (error) {
    return errorResponse(error, log);
  }
});

/** Removes a member, or leaves the workspace when the target is yourself. */
export const DELETE = withRequestLogging<Context>("workspace-member", async (request, log, { params }) => {
  try {
    const { slug, userId } = await params;
    const ctx = await requireWorkspaceApi(request, slug);
    const target = await findTarget(ctx, userId);
    const isSelf = target.userId === ctx.user.userId;

    if (isSelf) {
      if (!canLeave(target.role, await countOwners(ctx.org.id))) throw new AppError("Make someone else an owner before you leave", 409, "CONFLICT");
    } else if (!canRemoveMember(ctx.role, target.role)) {
      throw new AppError("You don't have permission to remove this member", 403, "FORBIDDEN");
    }

    await prisma.membership.delete({ where: { organizationId_userId: { organizationId: ctx.org.id, userId } } });
    log.info(isSelf ? "member_left" : "member_removed", { userId: ctx.user.userId, slug: ctx.org.slug, targetUserId: userId });
    return new Response(null, { status: 204 });
  } catch (error) {
    return errorResponse(error, log);
  }
});
