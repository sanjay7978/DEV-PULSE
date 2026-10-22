import { errorResponse } from "@/lib/api";
import { deleteNote } from "@/lib/hiring";
import { withRequestLogging } from "@/lib/logger";
import { requireWorkspaceApi } from "@/lib/workspace";

export const runtime = "nodejs";

/** Deletes a note: its author, or any admin or owner. */
export const DELETE = withRequestLogging<{ params: Promise<{ slug: string; noteId: string }> }>("note", async (request, log, { params }) => {
  try {
    const { slug, noteId } = await params;
    const ctx = await requireWorkspaceApi(request, slug);
    await deleteNote(ctx, noteId);
    log.info("note_deleted", { userId: ctx.user.userId, slug: ctx.org.slug, noteId });
    return new Response(null, { status: 204 });
  } catch (error) {
    return errorResponse(error, log);
  }
});
