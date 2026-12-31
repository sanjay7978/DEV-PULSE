import { NextResponse } from "next/server";
import { deleteAccount } from "@/lib/account";
import { errorResponse, jsonError } from "@/lib/api";
import { getSessionUser, sessionCookieOptions } from "@/lib/auth";
import { withRequestLogging } from "@/lib/logger";
import { isSameOrigin } from "@/lib/request";

export const runtime = "nodejs";

/** Deletes the signed-in user's own account and signs them out everywhere. */
export const DELETE = withRequestLogging("account", async (request, log) => {
  try {
    if (!isSameOrigin(request)) return jsonError("FORBIDDEN", "Cross-origin request rejected", 403);
    const user = await getSessionUser();
    if (!user) return jsonError("UNAUTHORIZED", "Please sign in", 401);
    await deleteAccount(user.userId);
    log.info("account_deleted", {});
    const response = new NextResponse(null, { status: 204 });
    response.cookies.set({ ...sessionCookieOptions(new Date(0)), value: "", maxAge: 0 });
    return response;
  } catch (error) {
    return errorResponse(error, log);
  }
});
