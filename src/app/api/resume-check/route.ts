import { z } from "zod";
import { errorResponse, jsonError } from "@/lib/api";
import { getStoredReport } from "@/lib/analysis-cache";
import { getSessionUser } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { withRequestLogging } from "@/lib/logger";
import { isSameOrigin } from "@/lib/request";
import { checkResume } from "@/lib/resume-check";
import { findGithubUsername, normalizeResumeText, RESUME_TEXT_MAX, RESUME_TEXT_MIN, redactContactDetails, stripInstructions } from "@/lib/resume-text";
import { githubUsernameSchema, type ResumeCheckResult, resumeCheckResultSchema } from "@/lib/schemas";
import { resolveResumeClaims } from "@/services/ai/resolve-resume-claims";
import { pdfToText, RESUME_PDF_MAX_BYTES } from "@/services/resume/pdf";

export const runtime = "nodejs";
// One LLM extraction (with fallback) at most.
export const maxDuration = 60;

const formSchema = z.object({
  username: z
    .string()
    .trim()
    .optional()
    .transform((value) => (value ? value.replace(/^@/, "") : undefined))
    .pipe(githubUsernameSchema.optional()),
  text: z.string().max(RESUME_TEXT_MAX * 4).optional(),
});

/**
 * Checks a resume (PDF upload or pasted text) against the stored GitHub
 * report for a username. The resume is read in memory, never stored or
 * logged; contact details are redacted before any LLM sees it.
 */
export const POST = withRequestLogging("resume-check", async (request, log) => {
  try {
    if (!isSameOrigin(request)) return jsonError("FORBIDDEN", "Cross-origin request rejected", 403);
    const user = await getSessionUser();
    if (!user) return jsonError("UNAUTHORIZED", "Please sign in", 401);

    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      throw new AppError("Send the resume as a form upload", 400, "VALIDATION_ERROR");
    }
    const file = form.get("file");
    const fields = formSchema.parse({
      username: typeof form.get("username") === "string" ? form.get("username") : undefined,
      text: typeof form.get("text") === "string" ? form.get("text") : undefined,
    });

    let raw: string;
    if (file instanceof File && file.size > 0) {
      if (file.size > RESUME_PDF_MAX_BYTES) throw new AppError("Resumes are limited to 2 MB.", 400, "RESUME_UNREADABLE");
      raw = await pdfToText(new Uint8Array(await file.arrayBuffer()));
    } else if (fields.text) {
      raw = fields.text;
    } else {
      throw new AppError("Upload a PDF or paste the resume text", 400, "VALIDATION_ERROR");
    }

    const { text, removed: ignoredInstructions } = stripInstructions(normalizeResumeText(raw));
    if (text.length < RESUME_TEXT_MIN) {
      throw new AppError("We couldn't read enough text from this resume. If it's a scanned image, paste the text instead.", 400, "RESUME_UNREADABLE");
    }

    const detectedUsername = findGithubUsername(text);
    const username = fields.username ?? detectedUsername;
    if (!username) throw new AppError("Enter the GitHub username to check against (no GitHub link was found in the resume)", 400, "VALIDATION_ERROR");

    const report = await getStoredReport(username);
    if (!report) {
      // The client analyzes the profile (it streams progress) and then retries.
      return jsonError("REPORT_NOT_FOUND", `Analyze @${username} first`, 404, { details: { username } });
    }

    const claims = await resolveResumeClaims(redactContactDetails(text), { userId: user.userId, log });
    const result: ResumeCheckResult = resumeCheckResultSchema.parse(
      checkResume(claims.claims, report, { source: claims.source, dropped: claims.dropped, limited: claims.source === "rules", ignoredInstructions }, detectedUsername),
    );

    // Counts only: never resume text, names, or claims.
    log.info("resume_checked", {
      userId: user.userId,
      username: report.profile.username,
      input: file instanceof File && file.size > 0 ? "pdf" : "text",
      chars: text.length,
      cached: claims.cached,
      ignoredInstructions,
      source: claims.source,
      ...result.summary,
      projects: result.projects.length,
      matchedProjects: result.projects.filter((project) => project.match).length,
    });
    return Response.json(result);
  } catch (error) {
    return errorResponse(error, log);
  }
});
