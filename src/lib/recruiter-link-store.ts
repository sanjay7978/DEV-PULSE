import { randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import { isRoleId, type RoleId } from "@/engine/roles";
import { prisma } from "@/lib/prisma";
import { RECRUITER_LINK_DAYS, RECRUITER_LINKS_PER_USER, type RecruiterResume, recruiterResumeSchema } from "@/lib/recruiter-brief";

/**
 * Recruiter links (/r/<token>). Owner-scoped like roadmaps: another user's id
 * behaves exactly like a missing one. Revoked and expired links never resolve.
 */

const DAY_MS = 24 * 60 * 60 * 1_000;

export interface RecruiterLinkSummary {
  id: string;
  token: string;
  username: string;
  role: RoleId;
  hasResume: boolean;
  createdAt: string;
  expiresAt: string;
  revoked: boolean;
}

export interface ResolvedRecruiterLink {
  username: string;
  role: RoleId;
  resume: RecruiterResume | null;
  resumeCheckedAt: string | null;
}

/** 128 random bits, base64url (22 characters). */
export function newToken(): string {
  return randomBytes(16).toString("base64url");
}

export const isTokenShaped = (value: string) => /^[A-Za-z0-9_-]{22}$/.test(value);

export async function countActiveLinks(userId: string, now = new Date()): Promise<number> {
  return prisma.recruiterLink.count({ where: { userId, revokedAt: null, expiresAt: { gt: now } } });
}

export async function createLink(
  userId: string,
  input: { username: string; role: RoleId; resume: RecruiterResume | null },
  now = new Date(),
): Promise<{ id: string; token: string; expiresAt: Date }> {
  return prisma.recruiterLink.create({
    data: {
      token: newToken(),
      userId,
      username: input.username.toLowerCase(),
      role: input.role,
      resume: input.resume ? (input.resume as unknown as Prisma.InputJsonValue) : undefined,
      resumeCheckedAt: input.resume ? now : null,
      expiresAt: new Date(now.getTime() + RECRUITER_LINK_DAYS * DAY_MS),
    },
    select: { id: true, token: true, expiresAt: true },
  });
}

export async function listLinks(userId: string): Promise<RecruiterLinkSummary[]> {
  const rows = await prisma.recruiterLink.findMany({
    where: { userId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: RECRUITER_LINKS_PER_USER * 3,
    select: { id: true, token: true, username: true, role: true, resumeCheckedAt: true, createdAt: true, expiresAt: true, revokedAt: true },
  });
  return rows.map((row) => ({
    id: row.id,
    token: row.token,
    username: row.username,
    role: isRoleId(row.role) ? row.role : "general",
    hasResume: row.resumeCheckedAt !== null,
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    revoked: row.revokedAt !== null,
  }));
}

/** Revoking keeps the row (so the owner sees it) but drops the stored resume result. */
export async function revokeLink(userId: string, id: string, now = new Date()): Promise<boolean> {
  const { count } = await prisma.recruiterLink.updateMany({
    where: { id, userId, revokedAt: null },
    data: { revokedAt: now, resume: Prisma.DbNull, resumeCheckedAt: null },
  });
  return count > 0;
}

export async function getLinkByToken(token: string, now = new Date()): Promise<ResolvedRecruiterLink | null> {
  if (!isTokenShaped(token)) return null;
  const row = await prisma.recruiterLink.findUnique({ where: { token } });
  if (!row || row.revokedAt || row.expiresAt <= now) return null;
  const resume = row.resume === null ? null : recruiterResumeSchema.safeParse(row.resume);
  return {
    username: row.username,
    role: isRoleId(row.role) ? row.role : "general",
    resume: resume?.success ? resume.data : null,
    resumeCheckedAt: resume?.success && row.resumeCheckedAt ? row.resumeCheckedAt.toISOString() : null,
  };
}
