import { z } from "zod";
import { ROLE_IDS } from "@/engine/roles";
import { getStoredReport } from "@/lib/analysis-cache";
import { errorResponse, jsonError } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { withRequestLogging } from "@/lib/logger";
import { consumeRateLimits, rateLimitHeaders } from "@/lib/rate-limit";
import { RECRUITER_LINKS_PER_USER, type RecruiterResume, resumeEvidence } from "@/lib/recruiter-brief";
import { countActiveLinks, createLink, listLinks } from "@/lib/recruiter-link-store";
import { isSameOrigin } from "@/lib/request";
import { githubUsernameSchema, type RecruiterLinkSummaryDto } from "@/lib/schemas";
import { prepareResume, readResumeForm } from "@/services/resume/prepare";

export const runtime = "nodejs";
// With a resume: one LLM extraction (with fallback) at most, as in the resume check.
export const maxDuration = 60;

const DAY_MS = 24 * 60 * 60 * 1_000;
const CREATES_PER_USER_PER_DAY = 20;

const formSchema = z.object({
  username: z.string().trim().transform((value) => value.replace(/^@/, "")).pipe(githubUsernameSchema),
  role: z.enum(ROLE_IDS).default("general"),
  attachResume: z.enum(["0", "1"]).default("0"),
});

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : undefined;
};

/** The signed-in user's recruiter links, newest first. */
export const GET = withRequestLogging("recruiter-links", async (_request, log) => {
  try {
    const user = await getSessionUser();
    if (!user) return jsonError("UNAUTHORIZED", "Please sign in", 401);
    const links: RecruiterLinkSummaryDto[] = (await listLinks(user.userId)).map(({ token, ...link }) => ({ ...link, url: `/r/${token}` }));
    return Response.json({ links }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return errorResponse(error, log);
  }
});

/**
 * Creates a private brief link for a stored report. With a resume, the check
 * is re-run here (never trusted from the client) and only its minimised
 * result is kept; the resume must name the same GitHub account.
 */
export const POST = withRequestLogging("recruiter-links", async (request, log) => {
  try {
    if (!isSameOrigin(request)) return jsonError("FORBIDDEN", "Cross-origin request rejected", 403);
    const user = await getSessionUser();
    if (!user) return jsonError("UNAUTHORIZED", "Please sign in", 401);

    const form = await readResumeForm(request);
    const input = formSchema.parse({ username: field(form, "username"), role: field(form, "role"), attachResume: field(form, "attachResume") });

    const limit = await consumeRateLimits([{ key: `recruiter-link:user:${user.userId}`, limit: CREATES_PER_USER_PER_DAY, windowMs: DAY_MS }]);
    if (!limit.allowed) {
      throw new AppError("You've made a lot of links today. Please try again tomorrow.", 429, "RATE_LIMITED", Number(rateLimitHeaders(limit)["Retry-After"]));
    }
    if ((await countActiveLinks(user.userId)) >= RECRUITER_LINKS_PER_USER) {
      throw new AppError(`You have ${RECRUITER_LINKS_PER_USER} active links. Revoke one first.`, 409, "VALIDATION_ERROR");
    }

    const report = await getStoredReport(input.username);
    if (!report) throw new AppError(`Analyze @${input.username} first`, 404, "REPORT_NOT_FOUND");

    let resume: RecruiterResume | null = null;
    if (input.attachResume === "1") {
      const prepared = await prepareResume(form, { userId: user.userId, log });
      if (prepared.status === "missing-report") throw new AppError(`Analyze @${prepared.username} first`, 404, "REPORT_NOT_FOUND");
      if (prepared.check.detectedUsername?.toLowerCase() !== input.username.toLowerCase()) {
        throw new AppError(`To attach a resume check, the resume must link to github.com/${input.username}.`, 422, "VALIDATION_ERROR");
      }
      resume = resumeEvidence(prepared.check);
    }

    const link = await createLink(user.userId, { username: input.username, role: input.role, resume });
    // Counts only: never resume text, names, or claims.
    log.info("recruiter_link_created", { userId: user.userId, username: input.username.toLowerCase(), role: input.role, resume: resume !== null, ...(resume ? resume.summary : {}) });
    return Response.json({ id: link.id, url: `/r/${link.token}`, expiresAt: link.expiresAt.toISOString(), hasResume: resume !== null }, { status: 201 });
  } catch (error) {
    return errorResponse(error, log);
  }
});
