import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { type XrayDescriptions, xrayDescriptionsSchema, xraySchema } from "@/lib/schemas";

/**
 * Cache of Repo X-rays: the diagram drawn at a commit, plus checked AI
 * one-liners once someone asked for them. Keeps GitHub's quota safe and lets
 * e2e run offline from seeded rows. Re-read from GitHub after a day.
 */

export const XRAY_TTL_MS = 24 * 60 * 60 * 1_000;

const payloadSchema = z.object({ repoUrl: z.string().url(), xray: xraySchema });
export type XrayPayload = z.infer<typeof payloadSchema>;

export interface CachedXray extends XrayPayload {
  descriptions: XrayDescriptions | null;
  fetchedAt: string;
}

const id = (username: string, repo: string, version: string) => ({ username: username.toLowerCase(), repo, version });

export async function getCachedXray(username: string, repo: string, version: string, now = new Date()): Promise<CachedXray | null> {
  const row = await prisma.xraySet.findUnique({ where: { username_repo_version: id(username, repo, version) } });
  if (!row || row.expiresAt <= now) return null;
  const payload = payloadSchema.safeParse(row.payload);
  if (!payload.success) return null;
  const descriptions = xrayDescriptionsSchema.safeParse(row.descriptions ? { lines: row.descriptions, source: row.descriptionsSource } : null);
  return { ...payload.data, descriptions: descriptions.success ? descriptions.data : null, fetchedAt: row.createdAt.toISOString() };
}

export async function storeXray(username: string, repo: string, version: string, value: XrayPayload, now = new Date()): Promise<void> {
  const key = id(username, repo, version);
  const existing = await prisma.xraySet.findUnique({ where: { username_repo_version: key } });
  // One-liners describe one commit's files; keep them only while the commit is the same.
  const keep = existing?.commit === value.xray.commit;
  const data = {
    commit: value.xray.commit,
    payload: value as unknown as Prisma.InputJsonValue,
    descriptions: keep && existing?.descriptions ? (existing.descriptions as Prisma.InputJsonValue) : Prisma.DbNull,
    descriptionsSource: keep ? existing?.descriptionsSource : null,
    createdAt: now,
    expiresAt: new Date(now.getTime() + XRAY_TTL_MS),
  };
  await prisma.xraySet.upsert({ where: { username_repo_version: key }, update: data, create: { ...key, ...data } });
  await prisma.xraySet.deleteMany({ where: { expiresAt: { lt: now } } });
}

export async function storeDescriptions(username: string, repo: string, version: string, descriptions: XrayDescriptions): Promise<void> {
  await prisma.xraySet.update({
    where: { username_repo_version: id(username, repo, version) },
    data: { descriptions: descriptions.lines as Prisma.InputJsonValue, descriptionsSource: descriptions.source },
  });
}
