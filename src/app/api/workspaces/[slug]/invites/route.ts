import { errorResponse, readJsonBody } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { createInviteRequestSchema, type InviteResponse, inviteResponseSchema } from "@/lib/hire-schemas";
import { withRequestLogging } from "@/lib/logger";
import { createInvite, requireWorkspaceApi } from "@/lib/workspace";
import { invitableRoles } from "@/lib/workspace-rules";

export const runtime = "nodejs";

/** Creates a single-use invite link (admins). The raw link is returned once and never stored. */
export const POST = withRequestLogging<{ params: Promise<{ slug: string }> }>("workspace-invites", async (request, log, { params }) => {
  try {
    const { org, user, role: actorRole } = await requireWorkspaceApi(request, (await params).slug, "admin");
    const { role } = createInviteRequestSchema.parse(await readJsonBody(request));
    if (!invitableRoles(actorRole).includes(role)) throw new AppError("Only owners can invite admins", 403, "FORBIDDEN");

    const invite = await createInvite(org.id, role, user.userId);
    log.info("invite_created", { userId: user.userId, slug: org.slug, role });

    const body: InviteResponse = inviteResponseSchema.parse({
      id: invite.id,
      url: new URL(`/invite/${invite.token}`, request.url).toString(),
      role: invite.role,
      expiresAt: invite.expiresAt.toISOString(),
    });
    return Response.json(body, { status: 201 });
  } catch (error) {
    return errorResponse(error, log);
  }
});
