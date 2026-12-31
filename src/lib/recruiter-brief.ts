import { z } from "zod";
import { type RoleId, ROLE_PRESETS, scoreForRole } from "@/engine/roles";
import { type HeadlineFact, headlineFacts } from "@/lib/headline-facts";
import { claimKey, claimsForRepo } from "@/lib/proof";
import type { AnalysisResult, ResumeCheckResult, ScoreSnapshot } from "@/lib/schemas";
import { changeHeadline, explainChange } from "@/lib/score-explain";
import { ownOriginals } from "@/lib/own-projects";

/**
 * The recruiter brief: one calm page built from the stored report, plus an
 * optional resume check. Pure. The resume is never stored; `resumeEvidence`
 * keeps only the check's result, minimised to what the brief shows.
 */

export const RECRUITER_LINK_DAYS = 90;
export const RECRUITER_LINKS_PER_USER = 10;
export const BRIEF_PROJECTS = 3;

const name = z.string().max(120);

/** What a recruiter link keeps from a resume check. Adding a field here is a privacy decision: the unit test pins the keys. */
export const recruiterResumeSchema = z.object({
  summary: z.object({ checkable: z.number().int().min(0), backed: z.number().int().min(0), notVisible: z.number().int().min(0) }),
  backed: z.array(z.object({ name, depth: z.string().max(40), repos: z.array(name).max(5) })).max(40),
  notVisible: z.array(name).max(40),
  projects: z
    .array(
      z.object({
        name,
        repo: name.nullable(),
        url: z.string().url().nullable(),
        confidence: z.enum(["strong", "possible"]).nullable(),
        backed: z.boolean(),
        authorship: z.string().max(200).nullable(),
      }),
    )
    .max(15),
});
export type RecruiterResume = z.infer<typeof recruiterResumeSchema>;

export function resumeEvidence(check: ResumeCheckResult): RecruiterResume {
  return recruiterResumeSchema.parse({
    summary: { checkable: check.summary.checkable, backed: check.summary.backed, notVisible: check.summary.notVisible },
    backed: check.skills.backed.slice(0, 40).map((skill) => ({ name: skill.name, depth: skill.depth, repos: skill.repos.slice(0, 5) })),
    notVisible: check.skills.notVisible.slice(0, 40).map((skill) => skill.name),
    projects: check.projects.slice(0, 15).map((project) => ({
      name: project.claim.name,
      repo: project.match?.repo ?? null,
      url: project.match?.url ?? null,
      confidence: project.match?.confidence ?? null,
      backed: project.backed,
      authorship: project.authorship?.text ?? null,
    })),
  });
}

export interface BriefProject {
  name: string;
  url: string;
  description: string | null;
  technologies: string[];
  tests: boolean;
  ci: boolean;
  commits: number | null;
  /** Deep links into the report's "Show me the code" drawer, for claims the report makes. */
  proofs: Array<{ label: string; href: string }>;
}

export interface BriefData {
  name: string;
  username: string;
  avatarUrl: string;
  url: string;
  summary: string;
  score: number;
  role: { id: RoleId; label: string; score: number } | null;
  facts: HeadlineFact[];
  categories: Array<{ id: string; label: string; score: number; max: number }>;
  projects: BriefProject[];
  trend: string | null;
  resume: (RecruiterResume & { checkedAt: string }) | null;
  analyzedAt: string;
  reportPath: string;
}

function proofLabel(key: string): string {
  if (key.startsWith("tech:")) return key.slice(5);
  return { tests: "Tests", ci: "CI", types: "Typing", containers: "Docker" }[key] ?? key;
}

/** Own original projects, best first (the engine's order), minus the profile README repo. */
export function briefProjects(report: AnalysisResult, reportPath: string): BriefProject[] {
  const login = report.profile.username.toLowerCase();
  return ownOriginals(report)
    .filter((project) => project.name.toLowerCase() !== login)
    .slice(0, BRIEF_PROJECTS)
    .map((project) => ({
      name: project.name,
      url: project.url,
      description: project.description,
      technologies: project.technologies.slice(0, 6),
      tests: project.practices.tests,
      ci: project.practices.ci,
      commits: project.commits,
      proofs: claimsForRepo(report, project.name)
        .slice(0, 4)
        .map((claim) => ({
          label: proofLabel(claimKey(claim)),
          href: `${reportPath}#proof=${encodeURIComponent(project.name)}:${encodeURIComponent(claimKey(claim))}`,
        })),
    }));
}

/** The latest change in words, when there are two comparable analyses. */
export function briefTrend(history: ScoreSnapshot[]): string | null {
  const latest = history.at(-1);
  if (!latest) return null;
  const same = history.filter((snapshot) => snapshot.scoringVersion === latest.scoringVersion);
  if (same.length < 2) return null;
  const first = same[0];
  const delta = latest.score - first.score;
  const since = new Date(first.analyzedAt).toLocaleDateString("en-US", { dateStyle: "medium" });
  const base = delta === 0 ? `No change since ${since}` : `${delta > 0 ? "Up" : "Down"} ${Math.abs(delta)} since ${since}`;
  const explained = explainChange(same[same.length - 2], latest);
  return explained && explained.scoreDelta !== 0 ? `${base}. Latest: ${changeHeadline(explained)}.` : `${base}.`;
}

export function briefData(
  report: AnalysisResult,
  { role, resume, resumeCheckedAt, history }: { role: RoleId; resume: RecruiterResume | null; resumeCheckedAt: string | null; history: ScoreSnapshot[] },
): BriefData {
  const reportPath = `/report/${report.profile.username.toLowerCase()}`;
  return {
    name: report.profile.name ?? report.profile.username,
    username: report.profile.username,
    avatarUrl: report.profile.avatarUrl,
    url: report.profile.url,
    summary: report.summary,
    score: report.score,
    role: role === "general" ? null : { id: role, label: ROLE_PRESETS[role].label, score: scoreForRole({ categories: report.scoring.categories, skillCoverage: report.skillCoverage }, role).score },
    facts: headlineFacts(report),
    categories: report.scoring.categories.map((category) => ({ id: category.id, label: category.label, score: category.score, max: category.max })),
    projects: briefProjects(report, reportPath),
    trend: briefTrend(history),
    resume: resume && resumeCheckedAt ? { ...resume, checkedAt: resumeCheckedAt } : null,
    analyzedAt: report.meta.analyzedAt,
    reportPath,
  };
}
