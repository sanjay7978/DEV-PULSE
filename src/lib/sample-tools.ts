import { extractRequirementsByRules, matchJob } from "@/lib/job-match";
import { checkResume } from "@/lib/resume-check";
import { extractResumeClaimsByRules, groundResumeClaims, MAX_SKILLS } from "@/lib/resume-claims";
import { findGithubUsername, normalizeResumeText, stripInstructions } from "@/lib/resume-text";
import { SAMPLE_CLAIMS } from "@/lib/sample-texts";
import { type AnalysisResult, analysisResultSchema, type JobMatchResult, type ResumeCheckResult } from "@/lib/schemas";

/**
 * Job fit and Resume check for the landing page's sample report. They run in
 * the visitor's browser with the same deterministic matching as the signed-in
 * tools, but read the text with keyword rules instead of AI. Nothing is sent
 * or stored. Loaded on first use, so the landing page doesn't pay for it.
 */

let sampleReport: Promise<AnalysisResult> | null = null;

/** The sample report, fetched once (a static file). A failed fetch can be retried. */
function loadSampleReport(): Promise<AnalysisResult> {
  sampleReport ??= fetch("/api/sample-report")
    .then(async (response) => {
      if (!response.ok) throw new Error(`Sample report: ${response.status}`);
      return analysisResultSchema.parse(await response.json());
    })
    .catch((error: unknown) => {
      sampleReport = null;
      throw error;
    });
  return sampleReport;
}

export function matchSampleJob(report: AnalysisResult, jobDescription: string): JobMatchResult {
  return {
    username: report.profile.username,
    ...matchJob(extractRequirementsByRules(jobDescription), report),
    source: "rules",
    droppedRequirements: 0,
    analyzedAt: report.meta.analyzedAt,
  };
}

/**
 * The example's claims are known, and grounding drops the ones no longer in
 * the text, so an edited example still works. Any other resume gets the
 * keyword rules, which find skills only.
 */
export function checkSampleResume(report: AnalysisResult, raw: string): ResumeCheckResult {
  const { text, removed } = stripInstructions(normalizeResumeText(raw));
  const { claims } = groundResumeClaims(SAMPLE_CLAIMS, text);
  const known = new Set(claims.skills.map((skill) => skill.toLowerCase()));
  const found = extractResumeClaimsByRules(text).skills.filter((skill) => !known.has(skill.toLowerCase()));
  return checkResume(
    { ...claims, skills: [...claims.skills, ...found].slice(0, MAX_SKILLS) },
    report,
    { source: "rules", dropped: 0, limited: claims.projects.length === 0, ignoredInstructions: removed },
    findGithubUsername(text),
  );
}

export const runSampleJob = async (jobDescription: string) => matchSampleJob(await loadSampleReport(), jobDescription);
export const runSampleResume = async (text: string) => checkSampleResume(await loadSampleReport(), text);
