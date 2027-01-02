import { z } from "zod";
import type { ProfileInput } from "@/engine";

/**
 * zod schema for the engine's raw input (`ProfileInput`), for snapshots kept
 * on disk: the landing sample and the score calibration cache. Validating
 * them means a hand-edited or outdated file fails loudly instead of being
 * cast.
 */
const repoInputSchema = z.object({
  name: z.string(),
  url: z.string(),
  description: z.string().nullable(),
  homepageUrl: z.string().nullable(),
  isFork: z.boolean(),
  isArchived: z.boolean(),
  isTemplate: z.boolean(),
  isEmpty: z.boolean(),
  diskUsageKb: z.number().nullable(),
  stars: z.number(),
  forks: z.number(),
  createdAt: z.string(),
  pushedAt: z.string().nullable(),
  primaryLanguage: z.string().nullable(),
  license: z.string().nullable(),
  topics: z.array(z.string()),
  languages: z.record(z.string(), z.number()),
  rootEntries: z.array(z.object({ name: z.string(), type: z.enum(["blob", "tree"]) })).nullable(),
  rootTreeOid: z.string().nullable().optional(),
  head: z.object({ oid: z.string(), committedAt: z.string(), passingSteps: z.record(z.string(), z.array(z.string())).nullable(), pendingRuns: z.array(z.object({ path: z.string(), committedAt: z.string(), passingSteps: z.array(z.string()) })).optional() }).nullable().optional(),
  commitCount: z.number().nullable(),
  authoredCommitCount: z.number().nullable(),
  files: z
    .object({
      readme: z.string().optional(),
      packageJson: z.string().optional(),
      requirementsTxt: z.string().optional(),
      pyprojectToml: z.string().optional(),
      workflows: z.record(z.string(), z.string()).optional(),
    })
    .nullable(),
  defaultBranch: z.string().nullable().optional(),
  image: z.string().optional(),
  tree: z.array(z.object({ path: z.string(), size: z.number().nullable(), oid: z.string().optional() })).nullable().optional(),
  samples: z.record(z.string(), z.string()).nullable().optional(),
  recentCommits: z
    .array(z.object({ at: z.string(), message: z.string(), author: z.string().nullable(), ci: z.enum(["success", "failure"]).nullable(), passingWorkflows: z.array(z.string()).optional(), additions: z.number().nullable().optional() }))
    .nullable()
    .optional(),
  homepageCheck: z.object({ ok: z.boolean(), status: z.number().nullable(), reason: z.string() }).nullable().optional(),
  releases: z.number().nullable().optional(),
  tags: z.number().nullable().optional(),
  closedIssues: z.number().nullable().optional(),
  earlyAuthoredCommits: z.number().nullable().optional(),
});

export const profileInputSchema = z.object({
  login: z.string(),
  name: z.string().nullable(),
  bio: z.string().nullable(),
  avatarUrl: z.string(),
  url: z.string(),
  createdAt: z.string(),
  followers: z.number(),
  following: z.number(),
  publicRepoCount: z.number(),
  repos: z.array(repoInputSchema),
  contributions: z.array(z.object({ date: z.string(), count: z.number() })).nullable(),
  mergedPullRequests: z
    .array(z.object({ repo: z.string(), owner: z.string(), stars: z.number(), mergedAt: z.string(), mergedBy: z.string().nullable() }))
    .nullable()
    .optional(),
  readGaps: z
    .object({
      repositories: z.boolean(),
      details: z.array(z.string()),
      authorship: z.array(z.string()),
      trees: z.array(z.string()),
      samples: z.array(z.string()),
      maintenance: z.boolean(),
    })
    .optional(),
}) satisfies z.ZodType<ProfileInput>;
