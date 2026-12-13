import { errorResponse, jsonError } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { removeHistory } from "@/lib/history";
import { withRequestLogging } from "@/lib/logger";
import { isSameOrigin } from "@/lib/request";
import { githubUsernameSchema } from "@/lib/schemas";
import { decodeParam } from "@/lib/route-param";

export const runtime = "nodejs";

/** Removes one profile from the signed-in user's history. */
export const DELETE = withRequestLogging<{ params: Promise<{ username: string }> }>("history", async (request, log, { params }) => {
  try {
    if (!isSameOrigin(request)) return jsonError("FORBIDDEN", "Cross-origin request rejected", 403);
    const user = await getSessionUser();
    if (!user) return jsonError("UNAUTHORIZED", "Please sign in", 401);

    const username = githubUsernameSchema.parse(decodeParam((await params).username));
    await removeHistory(user.userId, username);
    return new Response(null, { status: 204 });
  } catch (error) {
    return errorResponse(error, log);
  }
});
