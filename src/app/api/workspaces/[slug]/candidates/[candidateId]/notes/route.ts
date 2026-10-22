import { errorResponse, readJsonBody } from "@/lib/api";
import { noteRequestSchema } from "@/lib/hire-schemas";
import { addNote } from "@/lib/hiring";
import { withRequestLogging } from "@/lib/logger";
import { requireWorkspaceApi } from "@/lib/workspace";

export const runtime = "nodejs";

export const POST = withRequestLogging<{ params: Promise<{ slug: string; candidateId: string }> }>("candidate-notes", async (request, log, { params }) => {
  try {
    const { slug, candidateId } = await params;
    const ctx = await requireWorkspaceApi(request, slug);
    const { body } = noteRequestSchema.parse(await readJsonBody(request));
    await addNote(ctx, candidateId, body);
    // Never log the note itself: it can hold personal details.
    log.info("note_added", { userId: ctx.user.userId, slug: ctx.org.slug, candidateId, length: body.length });
    return new Response(null, { status: 201 });
  } catch (error) {
    return errorResponse(error, log);
  }
});
