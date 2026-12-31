import { extractRequirementsByRules, termPattern } from "@/lib/job-match";
import { type ResumeClaims, resumeClaimsSchema } from "@/lib/schemas";

/**
 * The parts of resume claim extraction that need no AI: grounding claims to
 * the text, and keyword rules. Pure and client-safe, so the sample report can
 * run the resume check in the browser.
 */

export const MAX_SKILLS = 40;

/** Letters and digits only, lowercase: "Fin-Track (2024)" → "fintrack2024". For "does this name appear" checks. */
const squash = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, "");

/**
 * Drops every claim that isn't in the resume text: skills and technologies by
 * whole-term match, project names and titles by their letters and digits.
 * Returns what was dropped, for logging and the eval.
 */
export function groundResumeClaims(claims: ResumeClaims, resumeText: string): { claims: ResumeClaims; dropped: string[] } {
  const dropped: string[] = [];
  const squashed = squash(resumeText);
  const present = (term: string) => {
    try {
      return termPattern(term).test(resumeText);
    } catch {
      return false;
    }
  };
  const keep = <T>(items: T[], label: (item: T) => string, test: (item: T) => boolean) =>
    items.filter((item) => {
      const ok = test(item);
      if (!ok) dropped.push(label(item));
      return ok;
    });

  const seen = new Set<string>();
  const skills = keep(claims.skills, (skill) => skill, present).filter((skill) => {
    const key = skill.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const projects = keep(claims.projects, (project) => project.name, (project) => squash(project.name).length >= 2 && squashed.includes(squash(project.name))).map((project) => ({
    ...project,
    technologies: keep(project.technologies, (technology) => technology, present),
  }));
  const experience = keep(claims.experience, (item) => item.title, (item) => squash(item.title).length >= 2 && squashed.includes(squash(item.title))).map((item) => ({
    ...item,
    organization: item.organization && squashed.includes(squash(item.organization)) ? item.organization : null,
  }));
  return { claims: resumeClaimsSchema.parse({ skills, projects, experience }), dropped };
}

/** Without an LLM: skills found by the job-match keyword rules; no projects or experience. */
export function extractResumeClaimsByRules(resumeText: string): ResumeClaims {
  const skills = extractRequirementsByRules(resumeText)
    .filter((item) => item.kind !== "other")
    .map((item) => item.name)
    .slice(0, MAX_SKILLS);
  return { skills, projects: [], experience: [] };
}
