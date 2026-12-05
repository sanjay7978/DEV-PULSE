import { findUngroundedTechnologies } from "@/engine/grounding";
import { termPattern } from "@/lib/job-match";
import type { AnalysisResult, InterviewQuestion } from "@/lib/schemas";

/**
 * The voice mock interview's scoring, pure and shared by the browser (live
 * metrics, follow-ups, the scorecard) and the server (checking AI feedback).
 * Everything here is deterministic: the score comes from what was said, and
 * AI scores can only move it within fixed limits.
 */

export const MOCK_LENGTHS = [3, 5] as const;
export const MAX_TRANSCRIPT = 3_000;
/** Answers shorter than this get the "go deeper" follow-up. */
export const SHORT_ANSWER_WORDS = 40;
export const MAX_FEEDBACK_ITEM = 180;

export interface AnswerContext {
  /** Every technology and language the report found (for spotting mentions). */
  technologies: string[];
  /** The question's repo technologies (what a strong answer could name). */
  repoTechnologies: string[];
}

export type Ownership = "i" | "we" | "mixed" | "none";

export interface AnswerMetrics {
  words: number;
  /** Null for typed answers. */
  seconds: number | null;
  wordsPerMinute: number | null;
  fillers: Array<{ word: string; count: number }>;
  fillerCount: number;
  technologies: string[];
  missed: string[];
  numbers: number;
  reasoning: boolean;
  verification: boolean;
  ownership: Ownership;
}

const FILLERS: Array<[string, RegExp]> = [
  ["um", /\b(?:um+|umm+)\b/gi],
  ["uh", /\b(?:uh+|erm+|er)\b/gi],
  ["you know", /\byou know\b(?!\s+(?:how|what|why|when|where|that|the|a|it)\b)/gi],
  ["basically", /\bbasically\b/gi],
  ["kind of", /\bkind of\b/gi],
  ["sort of", /\bsort of\b/gi],
  ["I mean", /\bi mean\b/gi],
  ["actually", /\bactually\b/gi],
  // "like" as a filler, not "I'd like", "would like", "looks like", "like the old version".
  [
    "like",
    /(?<!\b(?:would|'d|i|you|we|they|don't|didn't|really|also|just|to|feel|feels|look|looks|looked|something|things?|more|much|seems?|sounds?)\s)\blike\b(?!\s+(?:a|an|the|this|that|these|those|it|how|what|to|when|in|on|with|my|our|your)\b)/gi,
  ],
];

const NUMBER_WORDS =
  /\b(?:\d+(?:[.,]\d+)?%?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|fifty|hundred|thousand|million|percent|half|double|twice)\b/gi;
const REASONING = /\b(?:because|since|so that|trade-?offs?|instead of|rather than|the reason|chose|choose|decided|alternatives?|downside|pros? and cons?)\b/i;
const VERIFICATION =
  /\b(?:tests?|tested|testing|unit tests?|integration|pytest|jest|vitest|ci|pipeline|benchmark(?:ed|s)?|measured|metrics?|logs?|logging|monitor(?:ed|ing)?|debug(?:ged|ging)?|profil(?:ed|ing)|validat(?:e|ed|ion)|assert(?:ion)?s?)\b/i;
const FIRST_PERSON = /\b(?:i|i'm|i've|i'd|my|me|myself)\b/gi;
const TEAM = /\b(?:we|we're|we've|our|us|ourselves)\b/gi;

/** Control and bidi-override characters. */
const CONTROL = new RegExp("[\\u0000-\\u001f\\u007f-\\u009f\\u200b-\\u200f\\u2028-\\u202e\\u2066-\\u2069]", "g");

export function normalizeTranscript(text: string): string {
  return text
    .replace(CONTROL, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_TRANSCRIPT);
}

export function countWords(text: string): number {
  return text.split(/\s+/).filter((word) => /[A-Za-z0-9]/.test(word)).length;
}

/** Which of `names` the text mentions, as whole terms ("React Native" isn't React; JavaScript isn't Java). */
export function mentionedTechnologies(text: string, names: string[]): string[] {
  return [...new Set(names)].filter((name) => termPattern(name).test(text)).sort();
}

export function answerMetrics(raw: string, seconds: number | null, context: AnswerContext): AnswerMetrics {
  const text = normalizeTranscript(raw);
  const words = countWords(text);
  const fillers = FILLERS.map(([word, pattern]) => ({ word, count: text.match(pattern)?.length ?? 0 })).filter((item) => item.count > 0);
  const technologies = mentionedTechnologies(text, [...context.technologies, ...context.repoTechnologies]);
  const named = new Set(technologies);
  const mine = text.match(FIRST_PERSON)?.length ?? 0;
  const ours = text.match(TEAM)?.length ?? 0;
  const timed = seconds !== null && seconds >= 5;
  return {
    words,
    seconds,
    wordsPerMinute: timed ? Math.round((words / (seconds as number)) * 60) : null,
    fillers,
    fillerCount: fillers.reduce((sum, item) => sum + item.count, 0),
    technologies,
    missed: [...new Set(context.repoTechnologies)].filter((name) => !named.has(name)).sort(),
    numbers: text.match(NUMBER_WORDS)?.length ?? 0,
    reasoning: REASONING.test(text),
    verification: VERIFICATION.test(text),
    ownership: mine > 0 && ours > 0 ? (mine >= ours ? "i" : "mixed") : mine > 0 ? "i" : ours > 0 ? "we" : "none",
  };
}

/** The one follow-up the interviewer asks, from what the answer lacked; null for a strong answer. */
export function followUpFor(question: Pick<InterviewQuestion, "repo">, metrics: AnswerMetrics): string | null {
  const project = question.repo ? ` in ${question.repo}` : "";
  if (metrics.words < SHORT_ANSWER_WORDS) return `Can you go one level deeper on how that works${project}?`;
  if (metrics.ownership === "we") return `You said "we" a lot. Which part${project} did you build yourself?`;
  if (!metrics.reasoning) return "Why that approach over the alternatives? What did you trade off?";
  if (!metrics.verification) return "How did you know it worked? Did you test or measure it?";
  return null;
}

// ---------------------------------------------------------------- scoring

export interface AiScores {
  clarity: number;
  depth: number;
  evidence: number;
}

export interface ScoredAnswer {
  metrics: AnswerMetrics | null;
  /** Metrics of the follow-up answer, if one was asked and answered. */
  followUp: AnswerMetrics | null;
  followUpAsked: boolean;
  ai: AiScores | null;
}

export interface InterviewScore {
  overall: number;
  clarity: number;
  depth: number;
  evidence: number;
}

const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));
/** 1 inside [low, high], falling to 0 at half of low and double high. */
const band = (value: number, low: number, high: number) => (value < low ? clamp((value - low / 2) / (low / 2)) : value > high ? clamp(1 - (value - high) / high) : 1);

/** Rule scores for one answer, 0–100 each. Fixed weights, written out so the scorecard can explain them. */
export function ruleScores(answer: ScoredAnswer): AiScores {
  const metrics = answer.metrics;
  if (!metrics || metrics.words === 0) return { clarity: 0, depth: 0, evidence: 0 };
  const all = answer.followUp ? [metrics, answer.followUp] : [metrics];
  const words = all.reduce((sum, item) => sum + item.words, 0);
  const fillerRate = all.reduce((sum, item) => sum + item.fillerCount, 0) / Math.max(1, words);

  // Clarity: a full answer, a natural pace, few fillers.
  const length = band(metrics.words, 60, 260);
  const pace = metrics.wordsPerMinute === null ? 1 : band(metrics.wordsPerMinute, 110, 175);
  const fillers = clamp(1 - fillerRate / 0.08);
  const clarity = 0.4 * length + 0.25 * pace + 0.35 * fillers;

  // Depth: the why, enough substance, and a follow-up handled (or not needed).
  const reasoning = all.some((item) => item.reasoning) ? 1 : 0;
  const substance = clamp(words / 120);
  const followUp = !answer.followUpAsked ? 1 : answer.followUp ? clamp(answer.followUp.words / SHORT_ANSWER_WORDS) : 0;
  const depth = 0.4 * reasoning + 0.3 * substance + 0.3 * followUp;

  // Evidence: the real stack, how it was checked, and specifics (numbers or clear ownership).
  const named = new Set(all.flatMap((item) => item.technologies)).size;
  const verification = all.some((item) => item.verification) ? 1 : 0;
  const specifics = all.some((item) => item.numbers > 0) || all.some((item) => item.ownership === "i" || item.ownership === "mixed") ? 1 : 0;
  const evidence = 0.4 * clamp(named / 2) + 0.3 * verification + 0.3 * specifics;

  return { clarity: Math.round(clarity * 100), depth: Math.round(depth * 100), evidence: Math.round(evidence * 100) };
}

/** AI scores (1–5, already checked) can move each rule score by at most 40%. */
export const AI_WEIGHT = 0.4;

export function answerScores(answer: ScoredAnswer): AiScores {
  const rules = ruleScores(answer);
  if (!answer.ai || !answer.metrics || answer.metrics.words === 0) return rules;
  const blend = (rule: number, ai: number) => Math.round((1 - AI_WEIGHT) * rule + AI_WEIGHT * ((clamp(Math.round(ai), 1, 5) - 1) / 4) * 100);
  return { clarity: blend(rules.clarity, answer.ai.clarity), depth: blend(rules.depth, answer.ai.depth), evidence: blend(rules.evidence, answer.ai.evidence) };
}

/** The whole interview: skipped questions count as zero. Overall = 30% clarity, 35% depth, 35% evidence. */
export function interviewScore(answers: ScoredAnswer[]): InterviewScore {
  if (answers.length === 0) return { overall: 0, clarity: 0, depth: 0, evidence: 0 };
  const scores = answers.map(answerScores);
  const mean = (key: keyof AiScores) => Math.round(scores.reduce((sum, item) => sum + item[key], 0) / scores.length);
  const clarity = mean("clarity");
  const depth = mean("depth");
  const evidence = mean("evidence");
  return { overall: Math.round(0.3 * clarity + 0.35 * depth + 0.35 * evidence), clarity, depth, evidence };
}

// ---------------------------------------------------------------- feedback

export interface AnswerFeedback {
  strengths: string[];
  improve: string[];
  outline: string[];
  /** A short quote from the answer the feedback refers to; always a real substring. */
  quote: string | null;
}

const list = (items: string[]) => (items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`);

/** Feedback from the metrics alone: used without AI, and for anything the AI check removed. */
export function ruleFeedback(question: Pick<InterviewQuestion, "repo" | "focus">, metrics: AnswerMetrics | null, repoTechnologies: string[]): AnswerFeedback {
  if (!metrics || metrics.words === 0) {
    return {
      strengths: [],
      improve: ["This one was skipped. Even a short, honest answer beats silence: say what you'd look at first."],
      outline: outlineFor(question, repoTechnologies),
      quote: null,
    };
  }
  const strengths: string[] = [];
  if (metrics.technologies.length > 0) strengths.push(`You named the stack: ${list(metrics.technologies.slice(0, 3))}.`);
  if (metrics.reasoning) strengths.push("You explained why, not just what.");
  if (metrics.verification) strengths.push("You described how you checked that it worked.");
  if (metrics.ownership === "i") strengths.push("Clear ownership: you said what you built.");
  if (metrics.fillerCount === 0 && metrics.words >= SHORT_ANSWER_WORDS) strengths.push("No filler words. Clean delivery.");

  const improve: string[] = [];
  if (metrics.words < SHORT_ANSWER_WORDS) improve.push("Go deeper: aim for one to two minutes with one concrete example.");
  if (metrics.missed.length > 0 && metrics.technologies.length === 0) improve.push(`Name the stack: this repo uses ${list(metrics.missed.slice(0, 3))}.`);
  if (!metrics.reasoning) improve.push("Say why you chose it and what you gave up.");
  if (!metrics.verification) improve.push("Say how you tested or measured it.");
  if (metrics.ownership === "we") improve.push('Say "I" for the parts you built, so the interviewer can credit you.');
  const rate = metrics.fillerCount / Math.max(1, metrics.words);
  if (rate > 0.04) improve.push(`Cut the filler words (${metrics.fillerCount} in this answer). A short pause sounds more confident.`);

  return { strengths: strengths.slice(0, 2), improve: improve.slice(0, 2), outline: outlineFor(question, repoTechnologies), quote: null };
}

function outlineFor(question: Pick<InterviewQuestion, "repo" | "focus">, repoTechnologies: string[]): string[] {
  if (question.focus === "gap") return ["Where you've used it, even briefly", "What you'd do first on a real team", "How you'd check your work"];
  return [
    `What ${question.repo ?? "the project"} does and who it's for`,
    repoTechnologies.length > 0 ? `How the pieces fit: ${list(repoTechnologies.slice(0, 3))}` : "How the pieces fit together",
    "One decision you made, and what you traded off",
    "How you tested it, and what you'd change today",
  ];
}

// ---------------------------------------------------------------- checking AI feedback

/** Text no AI sentence may contain: links, markup, and talk about instructions or rubrics. */
export const INJECTION = /(https?:\/\/|www\.|[<>{}]|\b(ignore|instructions?|system prompt|as an ai|rubric)\b)/i;

const flatten = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export interface FeedbackContext {
  transcript: string;
  /** Technologies and languages the report proves (anything else must come from the answer itself). */
  allowedTechnologies: string[];
  /** Text of the trusted facts given to the model (question, repo facts); numbers may come from here or the answer. */
  facts: string;
}

/** Why an AI sentence was dropped; null when it's fine. */
export function checkFeedbackItem(text: string, context: FeedbackContext): "empty" | "too-long" | "injection" | "unknown-technology" | "invented-number" | null {
  const trimmed = text.trim();
  if (!trimmed) return "empty";
  if (trimmed.length > MAX_FEEDBACK_ITEM) return "too-long";
  if (INJECTION.test(trimmed)) return "injection";
  if (findUngroundedTechnologies(trimmed, [...context.allowedTechnologies, ...technologiesIn(context.transcript)]).length > 0) return "unknown-technology";
  const numbers = new Set([...(context.transcript.match(/\d+/g) ?? []), ...(context.facts.match(/\d+/g) ?? [])]);
  if ((trimmed.match(/\d+/g) ?? []).some((number) => !numbers.has(number))) return "invented-number";
  return null;
}

/** Technologies the speaker named themselves: feedback may repeat them back. */
function technologiesIn(transcript: string): string[] {
  return findUngroundedTechnologies(transcript, []);
}

export interface RawAnswerFeedback {
  scores: AiScores;
  strengths: string[];
  improve: string[];
  outline: string[];
  quote: string | null;
}

/** Keeps only what the check passes: real quotes, known technologies, known numbers, no injected text; scores clamped to 1–5. */
export function checkFeedback(raw: RawAnswerFeedback, context: FeedbackContext): { feedback: AnswerFeedback; scores: AiScores; dropped: number } {
  let dropped = 0;
  const keep = (items: string[], limit: number) =>
    items
      .map((item) => item.trim())
      .filter((item) => {
        const ok = checkFeedbackItem(item, context) === null;
        if (!ok) dropped += 1;
        return ok;
      })
      .slice(0, limit);
  let quote = raw.quote?.trim().replace(/^["“]|["”]$/g, "") ?? null;
  if (quote && (quote.length > 200 || !flatten(quote) || !flatten(context.transcript).includes(flatten(quote)))) {
    quote = null;
    dropped += 1;
  }
  const score = (value: number) => clamp(Math.round(Number.isFinite(value) ? value : 1), 1, 5);
  return {
    feedback: { strengths: keep(raw.strengths, 2), improve: keep(raw.improve, 2), outline: keep(raw.outline, 4), quote },
    scores: { clarity: score(raw.scores.clarity), depth: score(raw.scores.depth), evidence: score(raw.scores.evidence) },
    dropped,
  };
}

// ---------------------------------------------------------------- report context

type ReportFacts = Pick<AnalysisResult, "technologies" | "languageShare" | "projects" | "repositories">;

/** What an answer to `question` can be checked against: every proven technology, and the question's repo stack. */
export function answerContextFor(report: ReportFacts, question: Pick<InterviewQuestion, "repo">): AnswerContext {
  const technologies = [...new Set([...report.technologies.filter((item) => item.strength === "strong").map((item) => item.name), ...Object.keys(report.languageShare)])];
  const repo = question.repo?.toLowerCase();
  const project = repo ? report.projects.find((item) => item.name.toLowerCase() === repo) : undefined;
  const listed = repo ? report.repositories.find((item) => item.name.toLowerCase() === repo) : undefined;
  return { technologies, repoTechnologies: [...new Set([...(project?.technologies ?? []), ...(listed?.technologies ?? [])])].sort() };
}

// ---------------------------------------------------------------- highlighting

export interface Segment {
  text: string;
  kind: "plain" | "filler" | "technology";
}

/** Splits an answer for the scorecard: filler words and named technologies marked, everything else plain. */
export function highlightSegments(raw: string, technologies: string[]): Segment[] {
  const text = normalizeTranscript(raw);
  const marks: Array<{ start: number; end: number; kind: Segment["kind"] }> = [];
  const collect = (pattern: RegExp, kind: Segment["kind"]) => {
    const global = new RegExp(pattern.source, pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`);
    for (const match of text.matchAll(global)) {
      if (match.index === undefined || match[0].length === 0) continue;
      const start = match.index;
      const end = start + match[0].length;
      if (!marks.some((mark) => start < mark.end && end > mark.start)) marks.push({ start, end, kind });
    }
  };
  for (const name of technologies) collect(termPattern(name), "technology");
  for (const [, pattern] of FILLERS) collect(pattern, "filler");
  marks.sort((a, b) => a.start - b.start);

  const segments: Segment[] = [];
  let cursor = 0;
  for (const mark of marks) {
    if (mark.start > cursor) segments.push({ text: text.slice(cursor, mark.start), kind: "plain" });
    segments.push({ text: text.slice(mark.start, mark.end), kind: mark.kind });
    cursor = mark.end;
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor), kind: "plain" });
  return segments;
}
