import { errorResponse, jsonError } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { withRequestLogging } from "@/lib/logger";
import { revokeLink } from "@/lib/recruiter-link-store";
import { isSameOrigin } from "@/lib/request";

export const runtime = "nodejs";

/** Revokes one of the signed-in user's links; anyone else's id is a 404. */
export const DELETE = withRequestLogging<{ params: Promise<{ id: string }> }>("recruiter-links", async (request, log, { params }) => {
  try {
    if (!isSameOrigin(request)) return jsonError("FORBIDDEN", "Cross-origin request rejected", 403);
    const user = await getSessionUser();
    if (!user) return jsonError("UNAUTHORIZED", "Please sign in", 401);
    const { id } = await params;
    if (!(await revokeLink(user.userId, id))) return jsonError("LINK_NOT_FOUND", "No such link", 404);
    log.info("recruiter_link_revoked", { userId: user.userId });
    return new Response(null, { status: 204 });
  } catch (error) {
    return errorResponse(error, log);
  }
});
