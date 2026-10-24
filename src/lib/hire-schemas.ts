import { z } from "zod";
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

export type WorkspaceResponse = z.infer<typeof workspaceResponseSchema>;
export type InviteResponse = z.infer<typeof inviteResponseSchema>;
export type AcceptInviteResponse = z.infer<typeof acceptInviteResponseSchema>;
