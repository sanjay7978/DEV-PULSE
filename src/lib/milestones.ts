import { z } from "zod";
import { isTestPath } from "@/engine/evidence";
import { parsePackageJson, parsePyproject, parseRequirements } from "@/engine/facts";
import { TECH_RULES, type TechRule } from "@/engine/rules";
import { ownOriginals } from "@/lib/own-projects";
import { npmNameMatches, TEST_FILE } from "@/lib/proof";
import type { AnalysisResult } from "@/lib/schemas";

/**
 * When things really happened: the commit that added a technology, the first
 * test file or the first workflow to a repo. Pure; the GitHub reads live in
 * src/services/github/milestones.ts and the cache in src/lib/milestones-cache.ts.
 */

/** Bump when the lookup rules or the stored shape change; it keys the cache. */
export const MILESTONES_VERSION = "2027.1.2";

/** The snippet "Then vs now" shows of a project, stored beside its milestones (src/lib/then-now.ts). */
export const CODE_KEY = "code";

/** "tests", "ci" or "tech:<Name>"; CODE_KEY is stored with them but is not a milestone. */
export type MilestoneKey = string;

/** What a milestone's commit looked like (src/lib/commit-moment.ts picks it). Written by a GitHub user: plain text only. */
export const commitMomentSchema = z.object({
  /** The message's first line; null when it is empty or may hold a secret. */
  message: z.string().max(200).nullable(),
  /** Real lines of the commit that show the milestone; null when none are safe and readable. */
  snippet: z.object({ path: z.string(), lines: z.array(z.object({ n: z.number().int().positive(), text: z.string().max(200), hit: z.boolean() })).min(3).max(8) }).nullable(),
});
export type CommitMoment = z.infer<typeof commitMomentSchema>;

export const milestoneEventSchema = z.object({
  /** The commit author's own calendar day, as their clock had it. */
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  commit: z.string().regex(/^[0-9a-f]{40}$/),
  /** Only for commits a chapter shows; absent until it was read. */
  moment: commitMomentSchema.optional(),
});
export type MilestoneEvent = z.infer<typeof milestoneEventSchema>;

/** One repo's answers: an event, or null when GitHub's history doesn't settle the date. */
export const repoMilestonesSchema = z.record(z.string(), milestoneEventSchema.nullable());
export type RepoMilestones = z.infer<typeof repoMilestonesSchema>;

/** Repo name → its events. A missing key hasn't been looked up (yet); the story treats it like null. */
export const milestonesSchema = z.record(z.string(), repoMilestonesSchema);
export type Milestones = z.infer<typeof milestonesSchema>;

export interface RepoWant {
  repo: string;
  keys: MilestoneKey[];
}

type StoryProjects = Pick<AnalysisResult, "projects" | "technologies"> & { profile: { username: string } };

/** The projects Year in code is about: own originals, without the profile README repo. */
export function storyProjects(report: Pick<AnalysisResult, "projects"> & { profile: { username: string } }) {
  return ownOriginals(report).filter((project) => project.name.toLowerCase() !== report.profile.username.toLowerCase());
}

/** What one project can be the first of. GitHub Actions is the "ci" key, whether or not its checks pass today. */
export function milestoneKeys(project: AnalysisResult["projects"][number], technologies: AnalysisResult["technologies"]): MilestoneKey[] {
  const strong = new Set(technologies.filter((technology) => technology.strength === "strong" && technology.category !== "language").map((technology) => technology.name));
  const names = project.technologies.filter((name) => strong.has(name) && name !== "GitHub Actions").sort();
  const workflow = project.practices.ci || (project.technologies.includes("GitHub Actions") && strong.has("GitHub Actions"));
  return [...names.map((name) => `tech:${name}`), ...(project.practices.tests ? ["tests"] : []), ...(workflow ? ["ci"] : [])];
}

/** Every date the story needs, per repo. */
export function wantedMilestones(report: StoryProjects): RepoWant[] {
  return storyProjects(report)
    .map((project) => ({ repo: project.name, keys: milestoneKeys(project, report.technologies) }))
    .filter((want) => want.keys.length > 0);
}

/** A file that is a test by its name, not a helper in a test folder. */
export const isTestFile = (path: string) => TEST_FILE.test(path.split("/").pop() ?? "") && isTestPath(path);

export const techRule = (key: MilestoneKey): TechRule | null => (key.startsWith("tech:") ? (TECH_RULES.find((rule) => rule.name === key.slice(5)) ?? null) : null);

/** The manifests the engine reads, and so the only ones a dependency can be dated from. */
export const MANIFESTS = ["package.json", "requirements.txt", "pyproject.toml"] as const;
export type Manifest = (typeof MANIFESTS)[number];

/** Whether this version of a manifest declares the technology. */
export function declares(rule: TechRule, manifest: Manifest, text: string): boolean {
  if (manifest === "package.json") return parsePackageJson(text).dependencies.some((name) => npmNameMatches(rule, name));
  const names = manifest === "requirements.txt" ? parseRequirements(text) : parsePyproject(text);
  return names.some((name) => (rule.python ?? []).includes(name));
}

/** The manifests that could declare a technology. */
export const manifestsFor = (rule: TechRule): Manifest[] => [...(rule.npm ? (["package.json"] as const) : []), ...(rule.python ? (["requirements.txt", "pyproject.toml"] as const) : [])];
