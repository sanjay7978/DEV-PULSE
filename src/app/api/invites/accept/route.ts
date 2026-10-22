import { errorResponse, jsonError, readJsonBody } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { type AcceptInviteResponse, acceptInviteRequestSchema, acceptInviteResponseSchema } from "@/lib/hire-schemas";
import { withRequestLogging } from "@/lib/logger";
import { isSameOrigin } from "@/lib/request";
import { acceptInvite } from "@/lib/workspace";

export const runtime = "nodejs";

/** Joins a workspace with an invite token. */
export const POST = withRequestLogging("invite-accept", async (request, log) => {
  try {
    if (!isSameOrigin(request)) return jsonError("FORBIDDEN", "Cross-origin request rejected", 403);
    const user = await getSessionUser();
    if (!user) return jsonError("UNAUTHORIZED", "Please sign in", 401);

    const { token } = acceptInviteRequestSchema.parse(await readJsonBody(request));
    const { slug } = await acceptInvite(token, user.userId);
    log.info("invite_accepted", { userId: user.userId, slug });

    const body: AcceptInviteResponse = acceptInviteResponseSchema.parse({ slug });
    return Response.json(body);
  } catch (error) {
    return errorResponse(error, log);
  }
});
