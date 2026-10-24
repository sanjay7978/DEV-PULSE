import { z } from "zod";
import { ROLE_IDS } from "@/engine/roles";
import { optionalHandleSchema } from "@/lib/coding-handles";
import { JOB_STATUSES, JOB_TYPES, STAGES } from "@/lib/pipeline";
import { githubUsernameSchema, JOB_DESCRIPTION_MAX } from "@/lib/schemas";
import { WORKSPACE_NAME_MAX, WORKSPACE_NAME_MIN, WORKSPACE_ROLES, WORKSPACE_SLUG_PATTERN } from "@/lib/workspace-rules";

/**
 * Wire contract for the hiring side (workspaces, and later jobs and
 * candidates). Kept apart from schemas.ts, which is the GitHub-analysis API.
 */

export const workspaceSlugSchema = z.string().regex(WORKSPACE_SLUG_PATTERN, "Invalid workspace");
export const workspaceRoleSchema = z.enum(WORKSPACE_ROLES);

export const workspaceNameSchema = z
  .string()
  .trim()
  .min(WORKSPACE_NAME_MIN, `Name must be at least ${WORKSPACE_NAME_MIN} characters`)
  .max(WORKSPACE_NAME_MAX, `Name must be at most ${WORKSPACE_NAME_MAX} characters`);

/** 32 random bytes, base64url: same shape as session tokens. */
export const inviteTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/, "Invalid invite link");

export const createWorkspaceRequestSchema = z.object({ name: workspaceNameSchema }).strict();
export const updateWorkspaceRequestSchema = z.object({ name: workspaceNameSchema }).strict();
export const deleteWorkspaceRequestSchema = z.object({ confirmSlug: z.string().max(64) }).strict();
export const workspaceResponseSchema = z.object({ slug: workspaceSlugSchema, name: z.string() });

export const createInviteRequestSchema = z.object({ role: z.enum(["admin", "member"]) }).strict();
export const inviteResponseSchema = z.object({
  id: z.string(),
  url: z.string().url(),
  role: workspaceRoleSchema,
  expiresAt: z.string().datetime(),
});

export const updateMemberRequestSchema = z.object({ role: workspaceRoleSchema }).strict();

export const acceptInviteRequestSchema = z.object({ token: inviteTokenSchema }).strict();
export const acceptInviteResponseSchema = z.object({ slug: workspaceSlugSchema });

// ---------------------------------------------------------------------------
// Jobs, candidates, and the pipeline.

/** Trimmed optional text; an empty string means "not set" (stored as null). */
function optionalText(max: number, label: string) {
  return z
    .string()
    .trim()
    .max(max, `${label} must be at most ${max} characters`)
    .optional()
    .transform((value) => (value ? value : null));
}

export const JOB_TITLE_MAX = 120;
export const NOTE_MAX = 4_000;
export const IMPORT_MAX = 10;

export const jobInputSchema = z
  .object({
    title: z.string().trim().min(2, "Give the job a title").max(JOB_TITLE_MAX, `Titles are limited to ${JOB_TITLE_MAX} characters`),
    type: z.enum(JOB_TYPES),
    status: z.enum(JOB_STATUSES),
    location: optionalText(120, "Location"),
    description: z
      .string()
      .trim()
      .max(JOB_DESCRIPTION_MAX, `Job descriptions are limited to ${JOB_DESCRIPTION_MAX.toLocaleString("en-US")} characters`)
      .optional()
      .transform((value) => (value ? value : null)),
    rolePreset: z.enum(ROLE_IDS),
  })
  .strict();

export const jobResponseSchema = z.object({
  id: z.string(),
  /** Why requirements weren't extracted, when they weren't. */
  requirementsNote: z.string().nullable(),
});

const graduationYearSchema = z
  .union([z.number(), z.string().trim()])
  .optional()
  .transform((value, ctx) => {
    if (value === undefined || value === "") return null;
    const year = typeof value === "number" ? value : Number(value);
    if (!Number.isInteger(year) || year < 1980 || year > 2045) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Graduation year must be a year like 2026" });
      return z.NEVER;
    }
    return year;
  });

export const candidateInputSchema = z
  .object({
    name: z.string().trim().min(1, "Enter the candidate's name").max(120, "Names are limited to 120 characters"),
    email: z
      .string()
      .trim()
      .max(254)
      .optional()
      .transform((value) => (value ? value : null))
      .pipe(z.string().email("Enter a valid email address").nullable()),
    college: optionalText(160, "College"),
    graduationYear: graduationYearSchema,
    githubUsername: z
      .string()
      .trim()
      .optional()
      .transform((value) => (value ? value.replace(/^@/, "").replace(/^(?:https?:\/\/)?(?:www\.)?github\.com\//i, "").replace(/[/?#].*$/, "") : null))
      .pipe(githubUsernameSchema.nullable()),
    leetcodeUsername: optionalHandleSchema("leetcode"),
    codeforcesHandle: optionalHandleSchema("codeforces"),
  })
  .strict();

export const createCandidateRequestSchema = candidateInputSchema.extend({ jobId: z.string().min(1).max(64).optional() }).strict();
export const candidateResponseSchema = z.object({ id: z.string(), existing: z.boolean() });

export const addApplicationRequestSchema = z.object({ candidateId: z.string().min(1).max(64) }).strict();

export const moveApplicationRequestSchema = z
  .object({
    stage: z.enum(STAGES),
    index: z.number().int().min(0).max(100_000).optional(),
    rejectionReason: optionalText(300, "Reason"),
  })
  .strict();

export const noteRequestSchema = z.object({ body: z.string().trim().min(1, "Write something first").max(NOTE_MAX, `Notes are limited to ${NOTE_MAX.toLocaleString("en-US")} characters`) }).strict();

export const importRequestSchema = z.object({ usernames: z.array(githubUsernameSchema).min(1).max(IMPORT_MAX) }).strict();
export const importResponseSchema = z.object({ added: z.number().int(), alreadyInJob: z.number().int() });

export type JobInput = z.infer<typeof jobInputSchema>;
export type CandidateInput = z.infer<typeof candidateInputSchema>;
export type JobResponse = z.infer<typeof jobResponseSchema>;
export type CandidateResponse = z.infer<typeof candidateResponseSchema>;
export type ImportResponse = z.infer<typeof importResponseSchema>;

export type WorkspaceResponse = z.infer<typeof workspaceResponseSchema>;
export type InviteResponse = z.infer<typeof inviteResponseSchema>;
export type AcceptInviteResponse = z.infer<typeof acceptInviteResponseSchema>;
