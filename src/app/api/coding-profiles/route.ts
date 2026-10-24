import { errorResponse, jsonError, readJsonBody } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { type CodingProfileResponse, codingProfileRequestSchema, codingProfileResponseSchema } from "@/lib/coding-schemas";
import { withRequestLogging } from "@/lib/logger";
import { isSameOrigin } from "@/lib/request";
import { resolveCodingProfile } from "@/services/sources";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Public LeetCode / Codeforces facts for a handle (cached for 12 hours, shared by every workspace). */
export const POST = withRequestLogging("coding-profiles", async (request, log) => {
  try {
    if (!isSameOrigin(request)) return jsonError("FORBIDDEN", "Cross-origin request rejected", 403);
    const user = await getSessionUser();
    if (!user) return jsonError("UNAUTHORIZED", "Please sign in", 401);

    const { platform, handle } = codingProfileRequestSchema.parse(await readJsonBody(request));
    const result = await resolveCodingProfile(platform, handle, { userId: user.userId, log });
    const body: CodingProfileResponse = codingProfileResponseSchema.parse(result);
    return Response.json(body);
  } catch (error) {
    return errorResponse(error, log);
  }
});
