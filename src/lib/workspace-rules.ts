/**
 * Workspace roles and permissions. Pure and client-safe, so the settings page
 * shows exactly the controls the API will accept.
 *
 * - owner: everything, including roles and deleting the workspace
 * - admin: invite members, remove members, rename the workspace
 * - member: use the workspace (jobs, candidates)
 */

export const WORKSPACE_ROLES = ["owner", "admin", "member"] as const;
export type WorkspaceRoleId = (typeof WORKSPACE_ROLES)[number];

export const ROLE_LABELS: Record<WorkspaceRoleId, string> = { owner: "Owner", admin: "Admin", member: "Member" };

const RANK: Record<WorkspaceRoleId, number> = { member: 0, admin: 1, owner: 2 };

export function hasRole(role: WorkspaceRoleId, minimum: WorkspaceRoleId): boolean {
  return RANK[role] >= RANK[minimum];
}

export const WORKSPACE_NAME_MIN = 2;
export const WORKSPACE_NAME_MAX = 60;
export const WORKSPACE_SLUG_MAX = 40;
export const WORKSPACE_SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$/;

/** "Acme Hiring (India)" → "acme-hiring-india". Falls back to "workspace" when nothing usable is left. */
export function slugify(name: string): string {
  const slug = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, WORKSPACE_SLUG_MAX)
    .replace(/^-+|-+$/g, "");
  return slug || "workspace";
}

/** Roles an actor may hand out in an invite link. Nobody can invite an owner. */
export function invitableRoles(actor: WorkspaceRoleId): WorkspaceRoleId[] {
  if (actor === "owner") return ["admin", "member"];
  if (actor === "admin") return ["member"];
  return [];
}

/** Only owners change roles, and never their own (promote someone else, then leave). */
export function canChangeRole(actor: WorkspaceRoleId, { isSelf }: { isSelf: boolean }): boolean {
  return actor === "owner" && !isSelf;
}

/** Removing someone else: owners remove anyone, admins remove members only. Leaving is canLeave. */
export function canRemoveMember(actor: WorkspaceRoleId, target: WorkspaceRoleId): boolean {
  if (actor === "owner") return true;
  return actor === "admin" && target === "member";
}

/** A workspace always keeps at least one owner. */
export function canLeave(role: WorkspaceRoleId, ownerCount: number): boolean {
  return role !== "owner" || ownerCount > 1;
}

/** Demoting an owner must also leave one behind. */
export function keepsAnOwner(targetRole: WorkspaceRoleId, nextRole: WorkspaceRoleId, ownerCount: number): boolean {
  return !(targetRole === "owner" && nextRole !== "owner" && ownerCount <= 1);
}
