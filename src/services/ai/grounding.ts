import { type EngineResult, findUngroundedTechnologies } from "@/engine";
import type { CitedStrength, RecruiterInsights } from "@/types";
import type { AiInsights } from "./schema";

/**
 * Post-generation checks that keep LLM output tied to evidence:
 * - a strength must cite at least one real, counted repository of this user;
 * - no text may name a technology that wasn't detected (strong or weak)
 *   or a language the user doesn't write;
 * - no prose sentence may give the developer a level or seniority.
 * Unsupported strengths are dropped; unsupported sentences in prose fields
 * are removed. Nothing is rewritten, only filtered.
 */

export interface GroundingReport {
  strengthsDropped: number;
  sentencesRemoved: number;
  invalidCitations: string[];
  ungroundedTechnologies: string[];
}

export interface GroundedInsights {
  summary: string;
  insights: RecruiterInsights;
  report: GroundingReport;
}

/** "an intermediate developer", "senior-level engineer": a verdict on the person that the score can't support. */
const LEVEL_CLAIM = /\b(?:beginner|novice|junior|entry[- ]level|developing|intermediate|mid[- ]level|senior|advanced|expert|exceptional)(?:[- ]level)?(?:\s+[\w/-]+){0,2}\s+(?:developer|engineer|programmer|coder)\b/i;

function splitSentences(text: string): string[] {
  return text.split(/(?<=[.!?])\s+(?=[A-Z0-9"'(])/).filter(Boolean);
}

export function allowedTechnologies(engine: EngineResult): string[] {
  return [...engine.technologies.map((technology) => technology.name), ...Object.keys(engine.languageShare)];
}

export function groundInsights(raw: AiInsights, engine: EngineResult): GroundedInsights {
  const allowed = allowedTechnologies(engine);
  const counted = new Map(
    engine.repos.filter((repo) => repo.weight > 0).map((repo) => [repo.name.toLowerCase(), repo.name] as const),
  );
  const report: GroundingReport = { strengthsDropped: 0, sentencesRemoved: 0, invalidCitations: [], ungroundedTechnologies: [] };
  const ungrounded = new Set<string>();

  const strengths: CitedStrength[] = [];
  for (const strength of raw.strengths) {
    const repos = strength.repos.flatMap((name) => {
      const canonical = counted.get(name.trim().toLowerCase());
      if (!canonical) report.invalidCitations.push(name);
      return canonical ? [canonical] : [];
    });
    const unsupported = findUngroundedTechnologies(strength.claim, allowed);
    unsupported.forEach((name) => ungrounded.add(name));
    if (repos.length === 0 || unsupported.length > 0) {
      report.strengthsDropped += 1;
      continue;
    }
    strengths.push({ text: strength.claim, repos: [...new Set(repos)] });
  }

  const cleanProse = (text: string): string => {
    const kept = splitSentences(text).filter((sentence) => {
      const unsupported = findUngroundedTechnologies(sentence, allowed);
      unsupported.forEach((name) => ungrounded.add(name));
      const keep = unsupported.length === 0 && !LEVEL_CLAIM.test(sentence);
      if (!keep) report.sentencesRemoved += 1;
      return keep;
    });
    return kept.join(" ");
  };

  const summary = cleanProse(raw.summary);
  const projectInsights = cleanProse(raw.projectInsights);
  const profileAssessment = cleanProse(raw.profileAssessment);
  report.ungroundedTechnologies = [...ungrounded].sort();

  return {
    summary,
    insights: {
      strengths,
      // Limited-evidence items name absent technologies by design, so they aren't filtered.
      limitedEvidence: raw.limitedEvidence,
      projectInsights,
      recommendedRoles: raw.recommendedRoles,
      profileAssessment,
    },
    report,
  };
}
