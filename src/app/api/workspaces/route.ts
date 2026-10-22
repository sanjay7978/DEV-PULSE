import { errorResponse, jsonError, readJsonBody } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { createWorkspaceRequestSchema, type WorkspaceResponse, workspaceResponseSchema } from "@/lib/hire-schemas";
import { withRequestLogging } from "@/lib/logger";
import { isSameOrigin } from "@/lib/request";
import { createWorkspace } from "@/lib/workspace";

export const runtime = "nodejs";

/** Creates a workspace owned by the signed-in user. */
export const POST = withRequestLogging("workspaces", async (request, log) => {
  try {
    if (!isSameOrigin(request)) return jsonError("FORBIDDEN", "Cross-origin request rejected", 403);
    const user = await getSessionUser();
    if (!user) return jsonError("UNAUTHORIZED", "Please sign in", 401);

    const { name } = createWorkspaceRequestSchema.parse(await readJsonBody(request));
    const workspace = await createWorkspace(user.userId, name);
    log.info("workspace_created", { userId: user.userId, slug: workspace.slug });

    const body: WorkspaceResponse = workspaceResponseSchema.parse(workspace);
    return Response.json(body, { status: 201 });
  } catch (error) {
    return errorResponse(error, log);
  }
});
