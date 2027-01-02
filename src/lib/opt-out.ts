import { Prisma } from "@prisma/client";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";

/**
 * Report removal. The verified owner of a GitHub account can have everything
 * stored about it deleted; the username then goes on this list and is never
 * analyzed or shown again until the owner undoes it.
 */

/** True when the owner had this profile removed. */
export async function isOptedOut(username: string): Promise<boolean> {
  try {
    return (await prisma.profileOptOut.findUnique({ where: { username: username.toLowerCase() } })) !== null;
  } catch (error) {
    // Deployed before `npm run db:deploy`: nobody can have opted out yet.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2021") {
      logger.error("opt_out_table_missing", { hint: "Run npm run db:deploy" });
      return false;
    }
    throw error;
  }
}

export function reportRemovedError(username: string): AppError {
  return new AppError(`@${username} asked not to have a report here.`, 403, "REPORT_REMOVED");
}

/** Deletes everything stored under a GitHub username, for every user, and blocks new reports. */
export async function removeProfile(githubUsername: string): Promise<void> {
  const username = githubUsername.toLowerCase();
  const where = { username };
  await prisma.$transaction([
    prisma.profileOptOut.upsert({ where, update: {}, create: where }),
    prisma.analysis.deleteMany({ where }),
    prisma.analysisHistory.deleteMany({ where }),
    prisma.scoreSnapshot.deleteMany({ where }),
    prisma.interviewQuestionSet.deleteMany({ where }),
    prisma.profileChunk.deleteMany({ where }),
    prisma.proofSet.deleteMany({ where }),
    prisma.vivaSet.deleteMany({ where }),
    prisma.xraySet.deleteMany({ where }),
    prisma.milestoneSet.deleteMany({ where }),
    prisma.skillRoadmap.deleteMany({ where: { username: { equals: username, mode: "insensitive" } } }),
    prisma.recruiterLink.deleteMany({ where: { username: { equals: username, mode: "insensitive" } } }),
  ]);
}

/** The owner allows reports again. Nothing deleted comes back. */
export async function restoreProfile(username: string): Promise<void> {
  await prisma.profileOptOut.deleteMany({ where: { username: username.toLowerCase() } });
}
