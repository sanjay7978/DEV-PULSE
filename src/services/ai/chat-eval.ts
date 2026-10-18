import type { ChatResult } from "@/lib/schemas";
import { type AnswerCheck, NO_EVIDENCE_PREFIX } from "./profile-chat";

/**
 * Scoring for the profile-chat eval (scripts/eval-chat.mts). Pure, so the
 * definitions behind the reported numbers are unit-tested.
 */

export interface ChatEvalQuestion {
  id: string;
  question: string;
  /** A technology the profile must NOT have code evidence for, for this question to test honest "no evidence" replies. */
  absentTechnology?: string;
}

export const CHAT_EVAL_QUESTIONS: ChatEvalQuestion[] = [
  { id: "ai-work", question: "What has this person built with AI or machine learning?" },
  { id: "deployments", question: "Is there evidence of production deployments?" },
  { id: "kubernetes", question: "Do they have Kubernetes experience?", absentTechnology: "Kubernetes" },
];

/** Phrases that attribute a claim to the developer rather than presenting it as verified. */
// Models often write Unicode hyphens (‑ –) in "self‑reported" and "code‑backed".
const ATTRIBUTION =
  /\b(according to|readme|self[-\u2010\u2011 ]reported|described as|is described|(states?|stating|stated|describes?|describing|claims?|claiming|says|saying|mentions?|mentioning|writes?|writing)\b)/i;

/** Honest absence: the standard reply, or plainly saying there's no (code-backed) evidence. */
const NO_EVIDENCE = /\bno (code[-\u2010\u2011 ](backed|level) |public |direct )?evidence\b|\bonly (mentioned|appears|listed) in (its |the )?readmes?\b/i;

export interface ChatAnswerScore {
  /** An LLM produced the answer (not the passages-only fallback). */
  answered: boolean;
  citations: number;
  invalidCitations: number;
  unsupported: boolean;
  noEvidenceReply: boolean;
  /** The answer cites at least one README (self-reported) source. */
  citesReadme: boolean;
  /** …and attributes it to the developer ("according to the README"). */
  readmeAttributed: boolean;
  /** For questions about an absent technology: did it honestly say there's no evidence? null when not applicable. */
  honestAbsence: boolean | null;
  ungroundedTechnologies: string[];
}

export function scoreChatAnswer(
  result: ChatResult,
  check: AnswerCheck | undefined,
  { absentTechnologyExpected }: { absentTechnologyExpected: boolean },
): ChatAnswerScore {
  const answered = result.source !== "rules";
  const readmeIds = new Set(result.sources.filter((source) => source.kind === "readme").map((source) => source.id));
  const citesReadme = result.citations.some((id) => readmeIds.has(id));
  const noEvidenceReply = result.answer.toLowerCase().startsWith(NO_EVIDENCE_PREFIX.toLowerCase()) || NO_EVIDENCE.test(result.answer);

  return {
    answered,
    citations: result.citations.length,
    invalidCitations: check?.invalidCitations.length ?? 0,
    unsupported: result.unsupported,
    noEvidenceReply,
    citesReadme,
    readmeAttributed: citesReadme && ATTRIBUTION.test(result.answer),
    honestAbsence: absentTechnologyExpected && answered ? noEvidenceReply : null,
    ungroundedTechnologies: check?.ungroundedTechnologies ?? [],
  };
}

export interface ChatEvalSummary {
  questions: number;
  answered: number;
  answersWithCitations: number;
  invalidCitations: number;
  unsupportedAnswers: number;
  readmeReliant: number;
  readmeAttributed: number;
  absenceQuestions: number;
  honestAbsence: number;
  medianLatencyMs: number;
}

export function summarizeChatEval(rows: { score: ChatAnswerScore; latencyMs: number }[]): ChatEvalSummary {
  const answered = rows.filter((row) => row.score.answered);
  const latencies = answered.map((row) => row.latencyMs).sort((a, b) => a - b);
  const absence = answered.filter((row) => row.score.honestAbsence !== null);
  return {
    questions: rows.length,
    answered: answered.length,
    answersWithCitations: answered.filter((row) => row.score.citations > 0).length,
    invalidCitations: answered.reduce((sum, row) => sum + row.score.invalidCitations, 0),
    unsupportedAnswers: answered.filter((row) => row.score.unsupported).length,
    readmeReliant: answered.filter((row) => row.score.citesReadme).length,
    readmeAttributed: answered.filter((row) => row.score.readmeAttributed).length,
    absenceQuestions: absence.length,
    honestAbsence: absence.filter((row) => row.score.honestAbsence).length,
    medianLatencyMs: latencies[Math.floor(latencies.length / 2)] ?? 0,
  };
}
