import { Prisma, type ApplicationStage } from "@prisma/client";
import { isRoleId, type RoleId } from "@/engine/roles";
import { problemSolving } from "@/engine/competitive";
import { getStoredReports } from "@/lib/analysis-cache";
import type { CodingPlatform } from "@/lib/coding-handles";
import { codingKey, getCodingProfiles } from "@/lib/coding-profile-cache";
import type { CodingFacts } from "@/lib/coding-schemas";
import { AppError } from "@/lib/errors";
import type { CandidateInput, JobInput } from "@/lib/hire-schemas";
import type { Logger } from "@/lib/logger";
import { countStages, type Stage, type StageCounts } from "@/lib/pipeline";
import { prisma } from "@/lib/prisma";
import { jobRequirementSchema, JOB_DESCRIPTION_MIN, type JobRequirement } from "@/lib/schemas";
import { type ReportSummary, summarizeReport } from "@/lib/shortlist";
import type { WorkspaceContext } from "@/lib/workspace";
import { resolveJobRequirements } from "@/services/ai/resolve-job-requirements";

/**
 * Jobs, candidates, and the pipeline. Every function takes the workspace
 * context from requireWorkspaceApi/requireWorkspacePage and scopes every
 * query by its org id, so an id from another workspace is simply "not found".
 */

type Tx = Prisma.TransactionClient;

/** Lowercase lookup keys stored next to each handle. */
function handleKeys(input: CandidateInput) {
  return {
    githubKey: input.githubUsername?.toLowerCase() ?? null,
    leetcodeKey: input.leetcodeUsername?.toLowerCase() ?? null,
    codeforcesKey: input.codeforcesHandle?.toLowerCase() ?? null,
  };
}

const notFound = (what: string) => new AppError(`${what} not found`, 404, "NOT_FOUND");

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

async function recordActivity(
  db: Tx | typeof prisma,
  ctx: WorkspaceContext,
  type: string,
  { jobId, candidateId, data = {} }: { jobId?: string | null; candidateId?: string | null; data?: Prisma.InputJsonObject },
) {
  await db.activity.create({ data: { organizationId: ctx.org.id, actorId: ctx.user.userId, type, jobId: jobId ?? null, candidateId: candidateId ?? null, data } });
}

export function parseRequirements(value: Prisma.JsonValue | null): JobRequirement[] | null {
  if (value === null) return null;
  const parsed = jobRequirementSchema.array().safeParse(value);
  return parsed.success ? parsed.data : null;
}

// ---------------------------------------------------------------------------
// Jobs

async function extractRequirements(description: string | null, ctx: WorkspaceContext, log: Logger) {
  if (!description || description.length < JOB_DESCRIPTION_MIN) {
    return { requirements: null, source: null, note: description ? `Add at least ${JOB_DESCRIPTION_MIN} characters of description to match candidates against it.` : null };
  }
  try {
    const extracted = await resolveJobRequirements(description, { userId: ctx.user.userId, log });
    return { requirements: extracted.requirements as unknown as Prisma.InputJsonValue, source: extracted.source, note: null };
  } catch (error) {
    // The job is still saved; requirements can be extracted later by saving it again.
    if (error instanceof AppError && error.code === "RATE_LIMITED") {
      return { requirements: null, source: null, note: "Saved, but the job-requirements limit was reached, so candidates can't be matched yet. Save the job again later." };
    }
    throw error;
  }
}

export async function createJob(ctx: WorkspaceContext, input: JobInput, log: Logger): Promise<{ id: string; requirementsNote: string | null }> {
  const extracted = await extractRequirements(input.description, ctx, log);
  const job = await prisma.$transaction(async (tx) => {
    const created = await tx.job.create({
      data: {
        organizationId: ctx.org.id,
        createdById: ctx.user.userId,
        ...input,
        requirements: extracted.requirements ?? Prisma.DbNull,
        requirementsSource: extracted.source,
      },
      select: { id: true, title: true },
    });
    await recordActivity(tx, ctx, "job_created", { jobId: created.id, data: { title: created.title } });
    return created;
  });
  return { id: job.id, requirementsNote: extracted.note };
}

export async function updateJob(ctx: WorkspaceContext, jobId: string, input: JobInput, log: Logger): Promise<{ id: string; requirementsNote: string | null }> {
  const existing = await prisma.job.findFirst({ where: { id: jobId, organizationId: ctx.org.id }, select: { description: true, requirements: true } });
  if (!existing) throw notFound("Job");
  // Re-extract only when the description changed, or when an earlier extraction didn't happen.
  const needsExtraction = existing.description !== input.description || (input.description !== null && existing.requirements === null);
  const extracted = needsExtraction ? await extractRequirements(input.description, ctx, log) : null;

  await prisma.$transaction(async (tx) => {
    await tx.job.update({
      where: { id: jobId },
      data: {
        ...input,
        ...(extracted ? { requirements: extracted.requirements ?? Prisma.DbNull, requirementsSource: extracted.source } : {}),
      },
    });
    await recordActivity(tx, ctx, "job_updated", { jobId, data: { title: input.title } });
  });
  return { id: jobId, requirementsNote: extracted?.note ?? null };
}

export async function deleteJob(ctx: WorkspaceContext, jobId: string): Promise<void> {
  const { count } = await prisma.job.deleteMany({ where: { id: jobId, organizationId: ctx.org.id } });
  if (count === 0) throw notFound("Job");
}

export interface JobListItem {
  id: string;
  title: string;
  type: string;
  status: string;
  location: string | null;
  createdAt: Date;
  counts: StageCounts;
}

export async function listJobs(orgId: string): Promise<JobListItem[]> {
  const jobs = await prisma.job.findMany({
    where: { organizationId: orgId },
    orderBy: [{ createdAt: "desc" }],
    select: { id: true, title: true, type: true, status: true, location: true, createdAt: true, applications: { select: { stage: true } } },
  });
  const statusOrder: Record<string, number> = { open: 0, draft: 1, closed: 2 };
  return jobs
    .map(({ applications, ...job }) => ({ ...job, counts: countStages(applications.map((application) => application.stage)) }))
    .sort((a, b) => statusOrder[a.status] - statusOrder[b.status]);
}

export async function getJob(orgId: string, jobId: string) {
  const job = await prisma.job.findFirst({ where: { id: jobId, organizationId: orgId } });
  if (!job) return null;
  return { ...job, rolePreset: (isRoleId(job.rolePreset) ? job.rolePreset : "general") as RoleId, requirements: parseRequirements(job.requirements) };
}

// ---------------------------------------------------------------------------
// The board

export interface BoardCard {
  applicationId: string;
  candidateId: string;
  name: string;
  githubUsername: string | null;
  college: string | null;
  graduationYear: number | null;
  stage: Stage;
  position: number;
  rejectionReason: string | null;
  avatarUrl: string | null;
  summary: ReportSummary | null;
  leetcodeUsername: string | null;
  codeforcesHandle: string | null;
  /** Best of LeetCode / Codeforces (null = not assessed), from stored facts only. */
  problemSolving: { score: number; basis: CodingPlatform } | null;
  /** Linked coding profiles that haven't been fetched yet. */
  unfetched: Array<{ platform: CodingPlatform; handle: string }>;
}

/** Cards for one job, with each candidate's stored GitHub report summarized (no analysis is started). */
export async function getBoardCards(orgId: string, job: { id: string; rolePreset: RoleId; requirements: JobRequirement[] | null }): Promise<BoardCard[]> {
  const applications = await prisma.application.findMany({
    where: { jobId: job.id, organizationId: orgId },
    orderBy: [{ stage: "asc" }, { position: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      stage: true,
      position: true,
      rejectionReason: true,
      candidate: { select: { id: true, name: true, githubUsername: true, leetcodeUsername: true, codeforcesHandle: true, college: true, graduationYear: true } },
    },
  });
  const linked = (candidate: { leetcodeUsername: string | null; codeforcesHandle: string | null }) => [
    ...(candidate.leetcodeUsername ? [{ platform: "leetcode" as const, handle: candidate.leetcodeUsername }] : []),
    ...(candidate.codeforcesHandle ? [{ platform: "codeforces" as const, handle: candidate.codeforcesHandle }] : []),
  ];
  const [reports, coding] = await Promise.all([
    getStoredReports(applications.flatMap((application) => (application.candidate.githubUsername ? [application.candidate.githubUsername] : []))),
    getCodingProfiles(applications.flatMap((application) => linked(application.candidate))),
  ]);
  return applications.map((application) => {
    const { candidate } = application;
    const report = candidate.githubUsername ? reports.get(candidate.githubUsername.toLowerCase()) : undefined;
    return {
      applicationId: application.id,
      candidateId: candidate.id,
      name: candidate.name,
      githubUsername: candidate.githubUsername,
      college: candidate.college,
      graduationYear: candidate.graduationYear,
      stage: application.stage,
      position: application.position,
      rejectionReason: application.rejectionReason,
      avatarUrl: report?.profile.avatarUrl ?? null,
      summary: report ? summarizeReport(report, job.rolePreset, job.requirements) : null,
      leetcodeUsername: candidate.leetcodeUsername,
      codeforcesHandle: candidate.codeforcesHandle,
      ...codingSummary(linked(candidate), coding),
    };
  });
}

function codingSummary(linked: Array<{ platform: CodingPlatform; handle: string }>, coding: Map<string, CodingFacts>) {
  const facts = new Map(linked.map((link) => [link.platform, coding.get(codingKey(link.platform, link.handle)) ?? null]));
  const lc = facts.get("leetcode");
  const cf = facts.get("codeforces");
  const solving = problemSolving(lc?.platform === "leetcode" ? lc : null, cf?.platform === "codeforces" ? cf : null);
  return {
    problemSolving: solving.score !== null && solving.basis ? { score: solving.score, basis: solving.basis } : null,
    unfetched: linked.filter((link) => !facts.get(link.platform)),
  };
}

// ---------------------------------------------------------------------------
// Candidates and applications

async function nextPosition(tx: Tx, jobId: string, stage: ApplicationStage): Promise<number> {
  const last = await tx.application.findFirst({ where: { jobId, stage }, orderBy: { position: "desc" }, select: { position: true } });
  return (last?.position ?? -1) + 1;
}

async function requireJob(tx: Tx | typeof prisma, ctx: WorkspaceContext, jobId: string) {
  const job = await tx.job.findFirst({ where: { id: jobId, organizationId: ctx.org.id }, select: { id: true, title: true } });
  if (!job) throw notFound("Job");
  return job;
}

/** Adds the candidate to a job's Applied column. Returns false when they were already in it. */
async function addToJob(tx: Tx, ctx: WorkspaceContext, job: { id: string; title: string }, candidate: { id: string; name: string }): Promise<boolean> {
  const exists = await tx.application.findUnique({ where: { jobId_candidateId: { jobId: job.id, candidateId: candidate.id } }, select: { id: true } });
  if (exists) return false;
  await tx.application.create({
    data: { organizationId: ctx.org.id, jobId: job.id, candidateId: candidate.id, stage: "applied", position: await nextPosition(tx, job.id, "applied") },
  });
  await recordActivity(tx, ctx, "application_added", { jobId: job.id, candidateId: candidate.id, data: { name: candidate.name, job: job.title } });
  return true;
}

/**
 * Creates a candidate, optionally straight into a job. A GitHub username
 * already in the workspace reuses that candidate instead of duplicating them.
 */
export async function createCandidate(ctx: WorkspaceContext, input: CandidateInput, jobId?: string, source = "manual"): Promise<{ id: string; existing: boolean }> {
  try {
    return await prisma.$transaction(async (tx) => {
      const job = jobId ? await requireJob(tx, ctx, jobId) : null;
      const githubKey = input.githubUsername?.toLowerCase() ?? null;
      const existing = githubKey
        ? await tx.candidate.findUnique({ where: { organizationId_githubKey: { organizationId: ctx.org.id, githubKey } }, select: { id: true, name: true } })
        : null;
      const candidate =
        existing ??
        (await tx.candidate.create({
          data: { organizationId: ctx.org.id, addedById: ctx.user.userId, source, ...input, ...handleKeys(input) },
          select: { id: true, name: true },
        }));
      // Added straight into a job, "added X to <job>" says it all; one line, not two.
      if (job) await addToJob(tx, ctx, job, candidate);
      else if (!existing) await recordActivity(tx, ctx, "candidate_added", { candidateId: candidate.id, data: { name: candidate.name } });
      return { id: candidate.id, existing: existing !== null };
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new AppError("Someone else just added this candidate. Refresh and try again.", 409, "CONFLICT");
    throw error;
  }
}

export async function updateCandidate(ctx: WorkspaceContext, candidateId: string, input: CandidateInput): Promise<void> {
  try {
    await prisma.$transaction(async (tx) => {
      const { count } = await tx.candidate.updateMany({
        where: { id: candidateId, organizationId: ctx.org.id },
        data: { ...input, ...handleKeys(input) },
      });
      if (count === 0) throw notFound("Candidate");
      await recordActivity(tx, ctx, "candidate_updated", { candidateId, data: { name: input.name } });
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new AppError("Another candidate in this workspace already has that GitHub username", 409, "CONFLICT");
    throw error;
  }
}

export async function deleteCandidate(ctx: WorkspaceContext, candidateId: string): Promise<void> {
  const { count } = await prisma.candidate.deleteMany({ where: { id: candidateId, organizationId: ctx.org.id } });
  if (count === 0) throw notFound("Candidate");
}

export async function addApplication(ctx: WorkspaceContext, jobId: string, candidateId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const job = await requireJob(tx, ctx, jobId);
    const candidate = await tx.candidate.findFirst({ where: { id: candidateId, organizationId: ctx.org.id }, select: { id: true, name: true } });
    if (!candidate) throw notFound("Candidate");
    if (!(await addToJob(tx, ctx, job, candidate))) throw new AppError("This candidate is already in that job", 409, "CONFLICT");
  });
}

/**
 * Moves an application to `index` within `stage` (end of the column when
 * omitted) and renumbers that column. Leaving Rejected clears the reason.
 */
export async function moveApplication(
  ctx: WorkspaceContext,
  applicationId: string,
  { stage, index, rejectionReason }: { stage: Stage; index?: number; rejectionReason: string | null },
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const application = await tx.application.findFirst({
      where: { id: applicationId, organizationId: ctx.org.id },
      select: { id: true, jobId: true, stage: true, candidate: { select: { id: true, name: true } } },
    });
    if (!application) throw notFound("Application");

    const column = await tx.application.findMany({
      where: { jobId: application.jobId, stage, id: { not: application.id } },
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
      select: { id: true },
    });
    const ids = column.map((row) => row.id);
    ids.splice(Math.min(index ?? ids.length, ids.length), 0, application.id);
    for (const [position, id] of ids.entries()) {
      await tx.application.update({
        where: { id },
        data:
          id === application.id
            ? { stage, position, rejectionReason: stage === "rejected" ? rejectionReason : null }
            : { position },
      });
    }
    if (application.stage !== stage) {
      await recordActivity(tx, ctx, "stage_changed", {
        jobId: application.jobId,
        candidateId: application.candidate.id,
        data: { name: application.candidate.name, from: application.stage, to: stage, ...(stage === "rejected" && rejectionReason ? { reason: rejectionReason } : {}) },
      });
    }
  });
}

export async function removeApplication(ctx: WorkspaceContext, applicationId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const application = await tx.application.findFirst({
      where: { id: applicationId, organizationId: ctx.org.id },
      select: { id: true, jobId: true, job: { select: { title: true } }, candidate: { select: { id: true, name: true } } },
    });
    if (!application) throw notFound("Application");
    await tx.application.delete({ where: { id: application.id } });
    await recordActivity(tx, ctx, "application_removed", { jobId: application.jobId, candidateId: application.candidate.id, data: { name: application.candidate.name, job: application.job.title } });
  });
}

/** Adds GitHub usernames (e.g. from a shortlist) to a job, reusing candidates already in the workspace. */
export async function importToJob(ctx: WorkspaceContext, jobId: string, usernames: string[]): Promise<{ added: number; alreadyInJob: number }> {
  let added = 0;
  let alreadyInJob = 0;
  await prisma.$transaction(async (tx) => {
    const job = await requireJob(tx, ctx, jobId);
    for (const username of usernames) {
      const githubKey = username.toLowerCase();
      const candidate =
        (await tx.candidate.findUnique({ where: { organizationId_githubKey: { organizationId: ctx.org.id, githubKey } }, select: { id: true, name: true } })) ??
        (await (async () => {
          const created = await tx.candidate.create({
            data: { organizationId: ctx.org.id, addedById: ctx.user.userId, source: "shortlist", name: username, githubUsername: username, githubKey },
            select: { id: true, name: true },
          });
          return created;
        })());
      if (await addToJob(tx, ctx, job, candidate)) added += 1;
      else alreadyInJob += 1;
    }
  });
  return { added, alreadyInJob };
}

// ---------------------------------------------------------------------------
// Notes

export async function addNote(ctx: WorkspaceContext, candidateId: string, body: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const candidate = await tx.candidate.findFirst({ where: { id: candidateId, organizationId: ctx.org.id }, select: { id: true, name: true } });
    if (!candidate) throw notFound("Candidate");
    await tx.note.create({ data: { organizationId: ctx.org.id, candidateId, authorId: ctx.user.userId, body } });
    await recordActivity(tx, ctx, "note_added", { candidateId, data: { name: candidate.name } });
  });
}

/** Authors delete their own notes; admins and owners delete any. */
export async function deleteNote(ctx: WorkspaceContext, noteId: string): Promise<void> {
  const note = await prisma.note.findFirst({ where: { id: noteId, organizationId: ctx.org.id }, select: { authorId: true } });
  if (!note) throw notFound("Note");
  if (note.authorId !== ctx.user.userId && ctx.role === "member") throw new AppError("You can only delete your own notes", 403, "FORBIDDEN");
  await prisma.note.delete({ where: { id: noteId } });
}

// ---------------------------------------------------------------------------
// Read models for pages

export async function listCandidates(orgId: string, query: string) {
  const q = query.trim().slice(0, 100);
  return prisma.candidate.findMany({
    where: {
      organizationId: orgId,
      ...(q
        ? {
            OR: [
              { name: { contains: q, mode: "insensitive" } },
              { email: { contains: q, mode: "insensitive" } },
              { githubKey: { contains: q.toLowerCase() } },
              { leetcodeKey: { contains: q.toLowerCase() } },
              { codeforcesKey: { contains: q.toLowerCase() } },
              { college: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: {
      id: true,
      name: true,
      email: true,
      college: true,
      graduationYear: true,
      githubUsername: true,
      createdAt: true,
      applications: { select: { stage: true, job: { select: { id: true, title: true } } }, orderBy: { createdAt: "asc" } },
    },
  });
}

export async function getCandidate(orgId: string, candidateId: string) {
  return prisma.candidate.findFirst({
    where: { id: candidateId, organizationId: orgId },
    select: {
      id: true,
      name: true,
      email: true,
      college: true,
      graduationYear: true,
      githubUsername: true,
      leetcodeUsername: true,
      codeforcesHandle: true,
      source: true,
      createdAt: true,
      addedBy: { select: { name: true } },
      applications: {
        orderBy: { createdAt: "asc" },
        select: { id: true, stage: true, rejectionReason: true, job: { select: { id: true, title: true, status: true, rolePreset: true, requirements: true } } },
      },
      notes: { orderBy: { createdAt: "desc" }, select: { id: true, body: true, createdAt: true, authorId: true, author: { select: { name: true } } } },
    },
  });
}

export interface ActivityItem {
  id: string;
  type: string;
  actor: string | null;
  data: Record<string, unknown>;
  jobId: string | null;
  candidateId: string | null;
  createdAt: Date;
}

export async function recentActivity(orgId: string, filter: { jobId?: string; candidateId?: string } = {}, take = 20): Promise<ActivityItem[]> {
  const rows = await prisma.activity.findMany({
    where: { organizationId: orgId, ...filter },
    orderBy: { createdAt: "desc" },
    take,
    select: { id: true, type: true, data: true, jobId: true, candidateId: true, createdAt: true, actor: { select: { name: true } } },
  });
  return rows.map((row) => ({
    id: row.id,
    type: row.type,
    actor: row.actor?.name ?? null,
    data: row.data && typeof row.data === "object" && !Array.isArray(row.data) ? (row.data as Record<string, unknown>) : {},
    jobId: row.jobId,
    candidateId: row.candidateId,
    createdAt: row.createdAt,
  }));
}

/** Open and draft jobs the user can add candidates to, across their workspaces (for the shortlist's "Add to job"). */
export async function listImportTargets(userId: string) {
  const jobs = await prisma.job.findMany({
    where: { status: { not: "closed" }, organization: { memberships: { some: { userId } } } },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: { id: true, title: true, organization: { select: { slug: true, name: true } } },
  });
  return jobs.map((job) => ({ jobId: job.id, title: job.title, workspaceSlug: job.organization.slug, workspaceName: job.organization.name }));
}
