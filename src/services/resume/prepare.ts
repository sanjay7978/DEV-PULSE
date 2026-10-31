import { z } from "zod";
import { getStoredReport } from "@/lib/analysis-cache";
import { AppError } from "@/lib/errors";
import type { Logger } from "@/lib/logger";
import { checkResume } from "@/lib/resume-check";
import { findGithubUsername, normalizeResumeText, RESUME_TEXT_MAX, RESUME_TEXT_MIN, redactContactDetails, stripInstructions } from "@/lib/resume-text";
import { type AnalysisResult, githubUsernameSchema, type ResumeCheckResult, type ResumeClaims, resumeCheckResultSchema } from "@/lib/schemas";
import { resolveResumeClaims } from "@/services/ai/resolve-resume-claims";
import { pdfToText, RESUME_PDF_MAX_BYTES } from "@/services/resume/pdf";

/**
 * The steps every resume route shares: read the upload or pasted text, strip
 * lines addressed to AI tools, find the GitHub username, load the stored
 * report, redact contact details, extract claims (cached), and check them.
 * The resume is read in memory only, never stored or logged.
 */

const formSchema = z.object({
  username: z
    .string()
    .trim()
    .optional()
    .transform((value) => (value ? value.replace(/^@/, "") : undefined))
    .pipe(githubUsernameSchema.optional()),
  text: z.string().max(RESUME_TEXT_MAX * 4).optional(),
});

export type PreparedResume =
  | { status: "missing-report"; username: string }
  | {
      status: "ready";
      input: "pdf" | "text";
      chars: number;
      claimsCached: boolean;
      report: AnalysisResult;
      check: ResumeCheckResult;
      claims: ResumeClaims;
      /** The redacted text, in memory only (never stored or logged). */
      text: string;
    };

/** The multipart body, or a 400 when it isn't one. */
export async function readResumeForm(request: Request): Promise<FormData> {
  try {
    return await request.formData();
  } catch {
    throw new AppError("Send the resume as a form upload", 400, "VALIDATION_ERROR");
  }
}

export async function prepareResume(source: Request | FormData, { userId, log }: { userId: string; log: Logger }): Promise<PreparedResume> {
  const form = source instanceof FormData ? source : await readResumeForm(source);
  const file = form.get("file");
  const fields = formSchema.parse({
    username: typeof form.get("username") === "string" ? form.get("username") : undefined,
    text: typeof form.get("text") === "string" ? form.get("text") : undefined,
  });

  const isPdf = file instanceof File && file.size > 0;
  let raw: string;
  if (isPdf) {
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
  if (!report) return { status: "missing-report", username };

  const redacted = redactContactDetails(text);
  const claims = await resolveResumeClaims(redacted, { userId, log });
  const check = resumeCheckResultSchema.parse(
    checkResume(claims.claims, report, { source: claims.source, dropped: claims.dropped, limited: claims.source === "rules", ignoredInstructions }, detectedUsername),
  );
  return { status: "ready", input: isPdf ? "pdf" : "text", chars: text.length, claimsCached: claims.cached, report, check, claims: claims.claims, text: redacted };
}
