import { errorResponse, jsonError } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { withRequestLogging } from "@/lib/logger";
import { isSameOrigin } from "@/lib/request";
import { deleteRoadmap, renameRoadmap } from "@/lib/roadmap-store";
import { renameRoadmapRequestSchema } from "@/lib/schemas";

export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

const notFound = () => jsonError("ROADMAP_NOT_FOUND", "This roadmap doesn't exist", 404);

/** Renames one of the signed-in user's roadmaps. Anyone else's id is a 404. */
export const PATCH = withRequestLogging<Context>("roadmap", async (request, log, { params }) => {
  try {
    if (!isSameOrigin(request)) return jsonError("FORBIDDEN", "Cross-origin request rejected", 403);
    const user = await getSessionUser();
    if (!user) return jsonError("UNAUTHORIZED", "Please sign in", 401);
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new AppError("Request body must be valid JSON", 400, "INVALID_JSON");
    }
    const { title } = renameRoadmapRequestSchema.parse(body);
    if (!(await renameRoadmap(user.userId, (await params).id, title))) return notFound();
    return new Response(null, { status: 204 });
  } catch (error) {
    return errorResponse(error, log);
  }
});

export const DELETE = withRequestLogging<Context>("roadmap", async (request, log, { params }) => {
  try {
    if (!isSameOrigin(request)) return jsonError("FORBIDDEN", "Cross-origin request rejected", 403);
    const user = await getSessionUser();
    if (!user) return jsonError("UNAUTHORIZED", "Please sign in", 401);
    if (!(await deleteRoadmap(user.userId, (await params).id))) return notFound();
    return new Response(null, { status: 204 });
  } catch (error) {
    return errorResponse(error, log);
  }
});
