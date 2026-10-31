import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ROADMAPS_PER_USER, type RoadmapSource, roadmapRequirementSchema, roadmapSourceSchema } from "@/lib/schemas";
import type { RoadmapRequirement } from "@/lib/skill-roadmap";

/**
 * Saved skill-gap roadmaps. Every read and write is scoped to the owner:
 * another user's id behaves exactly like a missing one.
 */

export interface StoredRoadmap {
  id: string;
  username: string;
  title: string;
  source: RoadmapSource;
  requirements: RoadmapRequirement[];
  createdAt: string;
}

const requirementsSchema = z.array(roadmapRequirementSchema);

function parse(row: { id: string; username: string; title: string; source: string; requirements: unknown; createdAt: Date }): StoredRoadmap | null {
  const requirements = requirementsSchema.safeParse(row.requirements);
  const source = roadmapSourceSchema.safeParse(row.source);
  if (!requirements.success || !source.success) return null;
  return { id: row.id, username: row.username, title: row.title, source: source.data, requirements: requirements.data, createdAt: row.createdAt.toISOString() };
}

/** Saves a roadmap; past the per-user cap, the oldest ones are removed. */
export async function createRoadmap(userId: string, input: { username: string; title: string; source: RoadmapSource; requirements: RoadmapRequirement[] }): Promise<string> {
  return prisma.$transaction(async (tx) => {
    const row = await tx.skillRoadmap.create({
      data: { userId, username: input.username.toLowerCase(), title: input.title, source: input.source, requirements: input.requirements as unknown as Prisma.InputJsonValue },
      select: { id: true },
    });
    const keep = await tx.skillRoadmap.findMany({ where: { userId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: ROADMAPS_PER_USER, select: { id: true } });
    await tx.skillRoadmap.deleteMany({ where: { userId, id: { notIn: keep.map((item) => item.id) } } });
    return row.id;
  });
}

export async function listRoadmaps(userId: string): Promise<StoredRoadmap[]> {
  const rows = await prisma.skillRoadmap.findMany({ where: { userId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: ROADMAPS_PER_USER });
  return rows.map(parse).filter((item): item is StoredRoadmap => item !== null);
}

export async function getRoadmap(userId: string, id: string): Promise<StoredRoadmap | null> {
  const row = await prisma.skillRoadmap.findFirst({ where: { id, userId } });
  return row ? parse(row) : null;
}

/** Returns false when there's no such roadmap for this user. */
export async function renameRoadmap(userId: string, id: string, title: string): Promise<boolean> {
  const { count } = await prisma.skillRoadmap.updateMany({ where: { id, userId }, data: { title } });
  return count > 0;
}

export async function deleteRoadmap(userId: string, id: string): Promise<boolean> {
  const { count } = await prisma.skillRoadmap.deleteMany({ where: { id, userId } });
  return count > 0;
}
