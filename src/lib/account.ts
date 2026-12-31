import { prisma } from "@/lib/prisma";

/** Deletes a user and everything tied to them. Sessions, history, roadmaps and recruiter links go with the user row (cascade). */
export async function deleteAccount(userId: string): Promise<void> {
  await prisma.$transaction([
    // Usage counters carry the user id in their key ("chat:user:<id>").
    prisma.rateLimitBucket.deleteMany({ where: { key: { endsWith: `:user:${userId}` } } }),
    prisma.user.deleteMany({ where: { id: userId } }),
  ]);
}
