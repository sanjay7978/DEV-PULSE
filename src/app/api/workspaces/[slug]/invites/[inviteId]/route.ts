import { errorResponse } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { withRequestLogging } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { requireWorkspaceApi } from "@/lib/workspace";

export const runtime = "nodejs";

/** Revokes an unused invite (admins). */
export const DELETE = withRequestLogging<{ params: Promise<{ slug: string; inviteId: string }> }>("workspace-invite", async (request, log, { params }) => {
  try {
    const { slug, inviteId } = await params;
    const { org, user } = await requireWorkspaceApi(request, slug, "admin");
    const { count } = await prisma.invite.deleteMany({ where: { id: inviteId, organizationId: org.id, acceptedAt: null } });
    if (count === 0) throw new AppError("Invite not found", 404, "NOT_FOUND");
    log.info("invite_revoked", { userId: user.userId, slug: org.slug });
    return new Response(null, { status: 204 });
  } catch (error) {
    return errorResponse(error, log);
  }
});
