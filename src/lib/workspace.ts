import { createHash, randomBytes } from "node:crypto";
import { Prisma, type WorkspaceRole } from "@prisma/client";
import { notFound } from "next/navigation";
import { cache } from "react";
import { getSessionUser, requireSessionUser, type SessionUser } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { inviteTokenSchema } from "@/lib/hire-schemas";
import { prisma } from "@/lib/prisma";
import { consumeRateLimits, rateLimitHeaders, type RateLimitRule } from "@/lib/rate-limit";
import { isSameOrigin } from "@/lib/request";
import { hasRole, slugify, WORKSPACE_SLUG_PATTERN, type WorkspaceRoleId } from "@/lib/workspace-rules";

/**
 * Workspace access. Every page and route under a workspace goes through
 * requireWorkspacePage / requireWorkspaceApi, and every query it makes is
 * scoped by the returned org id. Non-members get a 404, so a workspace's
 * existence isn't revealed.
 */

export interface WorkspaceContext {
  user: SessionUser;
  org: { id: string; name: string; slug: string };
  role: WorkspaceRoleId;
}

export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1_000;
const DAY_MS = 24 * 60 * 60 * 1_000;
const HOUR_MS = 60 * 60 * 1_000;
/** Generous: dragging cards around a board is many small writes. */
const WRITES_PER_USER_PER_HOUR = 1_000;

async function findMembership(userId: string, slug: string): Promise<Omit<WorkspaceContext, "user"> | null> {
  if (!WORKSPACE_SLUG_PATTERN.test(slug)) return null;
  const membership = await prisma.membership.findFirst({
    where: { userId, organization: { slug } },
    select: { role: true, organization: { select: { id: true, name: true, slug: true } } },
  });
  return membership ? { org: membership.organization, role: membership.role } : null;
}

/**
 * For workspace pages: redirects signed-out visitors home, 404s for
 * non-members. Cached per request, so the layout and the page share one query.
 */
export const requireWorkspacePage = cache(async (slug: string): Promise<WorkspaceContext> => {
  const user = await requireSessionUser();
  const membership = await findMembership(user.userId, slug);
  if (!membership) notFound();
  return { user, ...membership };
});

/**
 * For workspace route handlers: same-origin check on writes, 401 without a
 * session, 404 for non-members, 403 when the role is too low.
 */
export async function requireWorkspaceApi(request: Request, slug: string, minimum: WorkspaceRoleId = "member"): Promise<WorkspaceContext> {
  if (request.method !== "GET" && request.method !== "HEAD" && !isSameOrigin(request)) {
    throw new AppError("Cross-origin request rejected", 403, "FORBIDDEN");
  }
  const user = await getSessionUser();
  if (!user) throw new AppError("Please sign in", 401, "UNAUTHORIZED");
  const membership = await findMembership(user.userId, slug);
  if (!membership) throw new AppError("Workspace not found", 404, "NOT_FOUND");
  if (!hasRole(membership.role, minimum)) throw new AppError("You don't have permission to do that in this workspace", 403, "FORBIDDEN");
  if (request.method !== "GET" && request.method !== "HEAD") {
    await enforceRateLimit({ key: `workspace:write:user:${user.userId}`, limit: WRITES_PER_USER_PER_HOUR, windowMs: HOUR_MS }, "You're making changes very quickly. Please wait a minute and try again.");
  }
  return { user, ...membership };
}

export async function enforceRateLimit(rule: RateLimitRule, message: string): Promise<void> {
  const result = await consumeRateLimits([rule]);
  if (!result.allowed) throw new AppError(message, 429, "RATE_LIMITED", Number(rateLimitHeaders(result)["Retry-After"]));
}

export interface WorkspaceSummary {
  slug: string;
  name: string;
  role: WorkspaceRoleId;
  memberCount: number;
}

export async function listWorkspaces(userId: string): Promise<WorkspaceSummary[]> {
  const memberships = await prisma.membership.findMany({
    where: { userId },
    orderBy: { createdAt: "asc" },
    select: { role: true, organization: { select: { slug: true, name: true, _count: { select: { memberships: true } } } } },
  });
  return memberships.map(({ role, organization }) => ({
    slug: organization.slug,
    name: organization.name,
    role,
    memberCount: organization._count.memberships,
  }));
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

/** Creates a workspace with the user as its owner. A taken slug gets a short random suffix. */
export async function createWorkspace(userId: string, name: string): Promise<{ slug: string; name: string }> {
  await enforceRateLimit({ key: `workspace:create:user:${userId}`, limit: 10, windowMs: DAY_MS }, "You've created a lot of workspaces today. Please try again tomorrow.");
  const base = slugify(name);
  for (let attempt = 0; attempt < 5; attempt++) {
    const slug = attempt === 0 ? base : `${base.slice(0, 34)}-${randomBytes(3).toString("hex")}`;
    try {
      const org = await prisma.organization.create({
        data: { name, slug, memberships: { create: { userId, role: "owner" } } },
        select: { slug: true, name: true },
      });
      return org;
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
    }
  }
  throw new AppError("Couldn't pick a unique address for this workspace. Try another name.", 409, "CONFLICT");
}

export function hashInviteToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Creates a single-use invite. Returns the raw token for the link; only its hash is stored. */
export async function createInvite(orgId: string, role: WorkspaceRole, createdById: string): Promise<{ id: string; token: string; role: WorkspaceRole; expiresAt: Date }> {
  await enforceRateLimit({ key: `workspace:invite:org:${orgId}`, limit: 50, windowMs: DAY_MS }, "This workspace has created a lot of invites today. Please try again tomorrow.");
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + INVITE_TTL_MS);
  const invite = await prisma.invite.create({
    data: { tokenHash: hashInviteToken(token), organizationId: orgId, role, createdById, expiresAt },
    select: { id: true, role: true, expiresAt: true },
  });
  return { ...invite, token };
}

export type InviteLookup =
  | { status: "valid"; org: { name: string; slug: string }; role: WorkspaceRoleId; invitedBy: string }
  | { status: "invalid" };

/** What the invite page shows. Used, expired and unknown links all look the same. */
export async function lookupInvite(token: string): Promise<InviteLookup> {
  if (!inviteTokenSchema.safeParse(token).success) return { status: "invalid" };
  const invite = await prisma.invite.findUnique({
    where: { tokenHash: hashInviteToken(token) },
    select: { role: true, expiresAt: true, acceptedAt: true, organization: { select: { name: true, slug: true } }, createdBy: { select: { name: true } } },
  });
  if (!invite || invite.acceptedAt || invite.expiresAt <= new Date()) return { status: "invalid" };
  return { status: "valid", org: invite.organization, role: invite.role, invitedBy: invite.createdBy.name };
}

/**
 * Joins the invite's workspace. The invite is consumed atomically, so a link
 * can't be used twice. Someone who is already a member keeps their role and
 * leaves the invite unused.
 */
export async function acceptInvite(token: string, userId: string): Promise<{ slug: string }> {
  const tokenHash = hashInviteToken(token);
  const invalid = new AppError("This invite link is invalid, expired, or already used", 404, "NOT_FOUND");
  const invite = await prisma.invite.findUnique({ where: { tokenHash }, select: { organizationId: true, role: true, organization: { select: { slug: true } } } });
  if (!invite) throw invalid;

  const existing = await prisma.membership.findUnique({ where: { organizationId_userId: { organizationId: invite.organizationId, userId } }, select: { role: true } });
  if (existing) return { slug: invite.organization.slug };

  try {
    await prisma.$transaction(async (tx) => {
      const claimed = await tx.invite.updateMany({ where: { tokenHash, acceptedAt: null, expiresAt: { gt: new Date() } }, data: { acceptedAt: new Date() } });
      if (claimed.count === 0) throw invalid;
      await tx.membership.create({ data: { organizationId: invite.organizationId, userId, role: invite.role } });
    });
  } catch (error) {
    // A double click raced us to the membership: the user is in, the invite stays unused.
    if (!isUniqueViolation(error)) throw error;
  }
  return { slug: invite.organization.slug };
}

export async function countOwners(orgId: string): Promise<number> {
  return prisma.membership.count({ where: { organizationId: orgId, role: "owner" } });
}
