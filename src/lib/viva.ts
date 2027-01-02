import { findUngroundedTechnologies } from "@/engine/grounding";
import { normalizePythonName } from "@/engine/facts";
import { TECH_RULES, type TechRule } from "@/engine/rules";
import { termPattern } from "@/lib/job-match";
import {
  AI_WEIGHT,
  type AiScores,
  type AnswerContext,
  answerContextFor,
  answerScores,
  INJECTION,
  outlineFor,
  type InterviewScore,
  ruleScores,
  type ScoredAnswer,
} from "@/lib/interview-answers";
import { MAX_FILE_CHARS, type ProofLine, snippetUrl } from "@/lib/proof";
import { type AnalysisResult, VIVA_MAX_QUESTIONS, type VivaQuestion as VivaQuestionDto } from "@/lib/schemas";
import { ownOriginals } from "@/lib/own-projects";
import { classifyPath, type PathContext } from "@/lib/xray";

/**
 * AI Viva: questions about the profile's code, with the lines on screen,
 * mixed with a few about its projects as a whole. Everything that decides
 * what is asked and whether it is acceptable lives here, pure and
 * deterministic (no clock, no randomness): which files are worth reading,
 * which window of a file to show, the template questions used when AI is
 * unavailable, the check every AI question must pass, and how much of the
 * code an answer talked about. The GitHub reads live in
 * src/services/github/viva-files.ts and the AI call in
 * src/services/ai/viva-questions.ts.
 */

/** Bump when the ranking, the window rules or the templates change; it keys the cache. */
export const VIVA_VERSION = "2026.12.4";

export const MAX_SNIPPET_LINES = 24;
export const MIN_FILE_LINES = 30;
export const MAX_REPOS = 3;
export const MAX_SNIPPETS = 5;
export const MAX_PER_REPO = 2;
export const MAX_QUESTION_WORDS = 40;
const MAX_IDENTIFIERS = 12;
const MAX_LINE_CHARS = 160;

export interface VivaSnippet {
  path: string;
  /** Line number of the first line shown. */
  startLine: number;
  lines: ProofLine[];
  /** Names defined or called in the window (3+ characters, no keywords). */
  identifiers: string[];
  /** Report-backed technologies the window shows. */
  technologies: string[];
  authorship?: { profileLines: number; attributedLines: number; codeLines: number };
}

export interface VivaQuestion {
  repo: string;
  question: string;
  outline: string[];
  source: "ai" | "template";
  snippet: VivaSnippet & { url: string; commit: string };
}

// ---------------------------------------------------------------- which files

const SOURCE_EXTENSION = /\.(?:[cm]?[jt]sx?|py|go|java|rs|rb|php|cs|kt|swift|c|cpp)$/i;
const NOT_HAND_WRITTEN = /(?:\.d\.ts|\.min\.[cm]?js|\.generated\.\w+|\.pb\.go|_pb2\.py|\.bundle\.js|\.snap)$/i;
const LAYER_WEIGHT: Record<string, number> = { server: 5, ai: 5, data: 4, core: 3, client: 1 };
const DECISION_NAME = /(?:auth|rate|limit|cache|queue|schema|\bdb\b|database|api|route|middleware|model|service|hook|worker|parser|compiler|session|token|retry|handler|controller|store|engine|scheduler)/i;

/** Files worth asking about, best first: decision-making code in the server, AI, data and core layers; never tests, configs, docs, generated or vendored files. */
export function rankSourceFiles(paths: string[], technologies: string[] = [], context: PathContext = { webServer: true, next: true }): string[] {
  const names = technologies.map((name) => name.toLowerCase().replace(/[^a-z0-9]/g, "")).filter((name) => name.length >= 4);
  return paths
    .flatMap((path) => {
      if (!SOURCE_EXTENSION.test(path) || NOT_HAND_WRITTEN.test(path)) return [];
      const layer = classifyPath(path, context);
      if (!layer || layer === "tests" || layer === "ci" || layer === "ship") return [];
      const name = path.split("/").pop() ?? path;
      const compact = path.toLowerCase().replace(/[^a-z0-9]/g, "");
      const score =
        (LAYER_WEIGHT[layer] ?? 0) +
        (DECISION_NAME.test(name) ? 3 : DECISION_NAME.test(path) ? 1 : 0) +
        (names.some((tech) => compact.includes(tech)) ? 1 : 0) -
        0.2 * (path.split("/").length - 1);
      return [{ path, score }];
    })
    .sort((a, b) => b.score - a.score || a.path.localeCompare(b.path))
    .map((item) => item.path);
}

// ---------------------------------------------------------------- picking a window

const KEYWORDS = new Set(
  (
    "if else for while switch case catch try finally return function async await new typeof instanceof void delete throw yield import export from default class extends super this self " +
    "const let var def elif except raise with lambda pass None True False true false null undefined print len range str int float bool dict list set tuple map filter push pop then " +
    "log error warn info require module exports func fn struct enum interface type package public private static final var String Object Array Promise Error Number Boolean"
  ).split(" "),
);
const DEFINITION = [
  /\b(?:function\*?|class|interface|def|func|fn|struct|enum|trait)\s+([A-Za-z_$][\w$]*)/,
  /\b(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*(?::[^=]+)?=>/,
  /\bexport\s+const\s+([A-Za-z_$][\w$]*)\s*=/,
];
const CALL = /(?<![\w$])([A-Za-z_$][\w$]*)\s*\(/g;
export const CONTROL_FLOW = /\b(?:try|catch|except|rescue|finally|retry|retries|transaction|\$transaction|throw|raise|defer|recover|rollback)\b/i;
export const COMMENT_LINE = /^\s*(?:\/\/|#|\*|\/\*|--)/;

const unique = (items: string[]) => [...new Set(items)];

function importPatterns(rule: TechRule): RegExp[] {
  const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const patterns: RegExp[] = [];
  for (const name of rule.npm ?? []) {
    patterns.push(name.endsWith("/*") ? new RegExp(`["']${escape(name.slice(0, -1))}`) : new RegExp(`["']${escape(name)}(?:/[^"']*)?["']`));
  }
  for (const name of rule.python ?? []) {
    patterns.push(new RegExp(`^\\s*(?:from|import)\\s+${escape(normalizePythonName(name)).replace(/-/g, "[_-]")}\\b`, "i"));
  }
  return patterns;
}

/** Whole-word, case-insensitive uses of a package's own name in code (`prisma.user.findMany`): only for names of 5+ letters. */
function usagePattern(rule: TechRule): RegExp | null {
  const names = [...(rule.npm ?? []).filter((name) => !name.startsWith("@") && !name.endsWith("/*")), ...(rule.python ?? [])].filter((name) => name.length >= 5);
  if (names.length === 0) return null;
  return new RegExp(`(?<![\\w$])(?:${names.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/-/g, "[_-]")).join("|")})(?![\\w$])`, "i");
}

export function definitionOf(line: string): string | null {
  for (const pattern of DEFINITION) {
    const name = line.match(pattern)?.[1];
    if (name) return name;
  }
  return null;
}

function safeIdentifier(name: string): boolean {
  return name.length >= 3 && name.length <= 40 && !KEYWORDS.has(name) && !INJECTION.test(name);
}

/** Names defined (first) and called in the lines, in order of appearance. */
function identifiersIn(lines: string[]): string[] {
  const defined: string[] = [];
  const called: string[] = [];
  for (const line of lines) {
    if (COMMENT_LINE.test(line)) continue;
    const defn = definitionOf(line);
    if (defn) defined.push(defn);
    for (const match of line.matchAll(CALL)) called.push(match[1]);
  }
  return unique([...defined, ...called]).filter(safeIdentifier).slice(0, MAX_IDENTIFIERS);
}

/**
 * The most decision-heavy window (at most MAX_SNIPPET_LINES lines) of a file:
 * report-backed technologies imported or used, function/class/handler
 * definitions and control flow (try/catch, retries, transactions) score;
 * comments and blank lines don't. Null for files that are too short, too
 * big, binary, or whose path can't be quoted safely.
 */
export function pickSnippet(
  path: string,
  text: string,
  technologies: string[],
  { lineAuthors, owner, requireOwner = false }: { lineAuthors?: ReadonlyMap<number, string>; owner?: string; requireOwner?: boolean } = {},
): VivaSnippet | null {
  if (text.length > MAX_FILE_CHARS || text.includes("\u0000") || INJECTION.test(path)) return null;
  const all = text.split(/\r?\n/).map((line) => (line.length > MAX_LINE_CHARS ? `${line.slice(0, MAX_LINE_CHARS - 1)}…` : line));
  if (all.at(-1) === "") all.pop();
  if (all.length < MIN_FILE_LINES) return null;

  const rules = TECH_RULES.filter((rule) => technologies.includes(rule.name));
  const imports = rules.map((rule) => ({ rule, imports: importPatterns(rule), usage: usagePattern(rule) }));
  const techOf = (line: string) =>
    imports.filter((item) => item.imports.some((pattern) => pattern.test(line)) || (item.usage && item.usage.test(line)));

  const weights = all.map((line) => {
    if (!line.trim() || COMMENT_LINE.test(line)) return 0;
    const techs = techOf(line);
    const imported = techs.some((item) => item.imports.some((pattern) => pattern.test(line)));
    return 0.4 + (definitionOf(line) ? 2 : 0) + (CONTROL_FLOW.test(line) ? 1 : 0) + (imported ? 3 : techs.length > 0 ? 1 : 0);
  });
  const prefix = [0];
  const codePrefix = [0];
  const ownerPrefix = [0];
  for (const [index, weight] of weights.entries()) {
    const code = weight > 0;
    prefix.push(prefix[index] + weight);
    codePrefix.push(codePrefix[index] + Number(code));
    ownerPrefix.push(ownerPrefix[index] + Number(code && owner !== undefined && lineAuthors?.get(index + 1)?.toLowerCase() === owner.toLowerCase()));
  }

  let best = 0;
  let bestScore = -1;
  for (let start = 0; start + MAX_SNIPPET_LINES <= all.length; start += 1) {
    const end = start + MAX_SNIPPET_LINES;
    if (requireOwner) {
      const ownerLines = ownerPrefix[end] - ownerPrefix[start];
      const codeLines = codePrefix[end] - codePrefix[start];
      if (ownerLines < 6 || ownerLines * 2 <= codeLines) continue;
    }
    const score = prefix[end] - prefix[start];
    if (score > bestScore + 1e-9) {
      best = start;
      bestScore = score;
    }
  }
  if (bestScore < 0) return null;
  let from = best;
  let to = best + MAX_SNIPPET_LINES - 1;
  while (from < to && !all[from].trim()) from += 1;
  while (to > from && !all[to].trim()) to -= 1;
  const window = all.slice(from, to + 1);
  if (window.filter((line) => line.trim() && !COMMENT_LINE.test(line)).length < 6) return null;

  const shown = unique(window.flatMap((line) => techOf(line).map((item) => item.rule.name))).sort();
  const lines: ProofLine[] = window.map((line, index) => ({
    n: from + index + 1,
    text: line,
    hit: Boolean(line.trim()) && !COMMENT_LINE.test(line) && (definitionOf(line) !== null || techOf(line).length > 0),
  }));
  const attributedLines = lines.filter((line) => weights[line.n - 1] > 0 && lineAuthors?.has(line.n)).length;
  const authorship = attributedLines > 0 ? {
    profileLines: ownerPrefix[to + 1] - ownerPrefix[from],
    attributedLines,
    codeLines: codePrefix[to + 1] - codePrefix[from],
  } : undefined;
  return { path, startLine: from + 1, lines, identifiers: identifiersIn(window), technologies: shown, ...(authorship && { authorship }) };
}

/** Describe Git attribution and the visible sample coverage without asserting who wrote the code. */
export function vivaAuthorshipLabel(authorship: VivaSnippet["authorship"]): string {
  if (!authorship) return "Line authorship unverified";
  const { profileLines, attributedLines, codeLines } = authorship;
  const unknown = codeLines - attributedLines;
  return `Git blame links ${profileLines} of ${codeLines} code lines to this profile${unknown > 0 ? ` · ${unknown} unverified` : ""}`;
}

// ---------------------------------------------------------------- which repos and snippets

type VivaReport = Pick<AnalysisResult, "profile" | "projects" | "repositories">;

export interface VivaRepo {
  name: string;
  url: string;
  /** Technologies the report proves in this repo's code. */
  technologies: string[];
}

/** Own original repos (not the profile README repo), best evidence first, at most MAX_REPOS. */
export function vivaRepos(report: VivaReport): VivaRepo[] {
  const username = report.profile.username.toLowerCase();
  const weight = new Map(report.repositories.map((repo) => [repo.name, repo.weight]));
  return ownOriginals(report)
    .filter((project) => project.name.toLowerCase() !== username)
    .sort((a, b) => (weight.get(b.name) ?? 0) - (weight.get(a.name) ?? 0) || a.name.localeCompare(b.name))
    .slice(0, MAX_REPOS)
    .map((project) => ({ name: project.name, url: project.url, technologies: project.technologies }));
}

export interface Candidate {
  repo: string;
  snippet: VivaSnippet;
}

/**
 * At most MAX_SNIPPETS snippets, MAX_PER_REPO per repo, each from a different
 * file. Candidates are in preference order; repos take turns so the first
 * repo can't use every slot.
 */
export function selectSnippets(candidates: Candidate[]): Candidate[] {
  const perRepo = new Map<string, Candidate[]>();
  const seen = new Set<string>();
  for (const candidate of candidates) {
    const key = `${candidate.repo}\u0000${candidate.snippet.path}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const list = perRepo.get(candidate.repo) ?? [];
    if (list.length < MAX_PER_REPO) perRepo.set(candidate.repo, [...list, candidate]);
  }
  const rounds = [...perRepo.values()];
  const picked: Candidate[] = [];
  for (let round = 0; round < MAX_PER_REPO; round += 1) {
    for (const list of rounds) if (list[round] && picked.length < MAX_SNIPPETS) picked.push(list[round]);
  }
  return picked;
}

/** The snippet with its permalink at the commit, as the questions carry it. */
export function withPermalink(snippet: VivaSnippet, repoUrl: string, commit: string): VivaQuestion["snippet"] {
  const lines = snippet.lines.map((line) => ({ ...line, hit: true }));
  return { ...snippet, url: snippetUrl(repoUrl, commit, { path: snippet.path, kind: "file", lines }), commit };
}

// ---------------------------------------------------------------- facts about a snippet

const codeOf = (snippet: Pick<VivaSnippet, "path" | "lines">) => [snippet.path, ...snippet.lines.map((line) => line.text)].join("\n");
const NUMBER = /\d+(?:\.\d+)*/g;

export function snippetFacts(snippet: VivaSnippet) {
  const code = snippet.lines.map((line) => line.text).join("\n");
  return {
    tries: /\b(?:try|catch|except|rescue|finally|recover)\b/.test(code),
    transaction: /transaction|rollback|\bcommit\b/i.test(code),
    concurrent: /\b(?:async|await|Promise|goroutine|thread|lock|mutex)\b|\bgo\s+\w+\(/.test(code),
  };
}

/** The trusted facts for feedback: the numbers in the code may be repeated, the names are known. */
export function vivaFacts(snippet: VivaSnippet): string {
  return JSON.stringify({
    code_file: snippet.path,
    code_identifiers: snippet.identifiers,
    code_technologies: snippet.technologies,
    code_numbers: unique(codeOf(snippet).match(NUMBER) ?? []),
  });
}

// ---------------------------------------------------------------- templates

function hash(text: string): number {
  let value = 2166136261;
  for (let index = 0; index < text.length; index += 1) value = Math.imul(value ^ text.charCodeAt(index), 16777619);
  return value >>> 0;
}

/**
 * A question built only from the snippet's own facts: its path, names it
 * defines or calls, the technology it uses, and whether it handles errors or
 * shares state. The variant is picked by a hash, so it is stable. Always
 * passes `checkVivaQuestion`.
 */
export function templateQuestion(snippet: VivaSnippet, repo: string): string {
  const { path } = snippet;
  const id = snippet.identifiers[0];
  const tech = snippet.technologies[0];
  const facts = snippetFacts(snippet);
  const options: string[] = [];
  if (id && tech) options.push(`In \`${path}\` you use ${tech} around \`${id}\`. Why did you pick ${tech} for this part, and what would break if you swapped it out?`);
  if (id && facts.tries) options.push(`\`${path}\` handles failures around \`${id}\`. What error are you guarding against there, and what should the caller see when it happens?`);
  if (id && (facts.transaction || facts.concurrent)) options.push(`\`${id}\` in \`${path}\` touches shared state. What could go wrong if two requests ran it at the same time, and how does this code prevent it?`);
  if (id) {
    options.push(`Walk me through \`${id}\` in \`${path}\`: what goes in, what comes out, and which edge case worries you most?`);
    options.push(`If you had to test \`${id}\` in \`${path}\` tomorrow, what would you check first, and what would you refactor?`);
  }
  if (options.length === 0) options.push(`Walk me through what \`${path}\` does, and one decision in it you would make differently today.`);
  return options[hash(`${repo}|${path}|${snippet.startLine}`) % options.length];
}

export function templateOutline(snippet: VivaSnippet): string[] {
  const id = snippet.identifiers[0];
  return [
    id ? `What \`${id}\` does and why it lives in this file` : "What this file does and why it is separate",
    "One alternative you considered and what you traded off",
    "How you would test it, or know it works in production",
    "What you would change today",
  ];
}

// ---------------------------------------------------------------- checking AI questions

export type VivaRejection = "empty" | "too-long" | "injection" | "unknown-identifier" | "unknown-technology" | "invented-number" | "ungrounded";

/** Backticked names in `text` that don't appear in the snippet's code or path. */
export function unknownBackticks(text: string, snippet: VivaSnippet): string[] {
  const code = codeOf(snippet);
  return [...text.matchAll(/`([^`]+)`/g)].map((match) => match[1].trim().replace(/\(\)$/, "")).filter((token) => token && !code.includes(token));
}

/** Whether the text names a technology, by its own name or an alias ("Postgres" for PostgreSQL). */
function mentionsTechnology(text: string, name: string): boolean {
  const aliases = TECH_RULES.find((rule) => rule.name === name)?.aliases ?? [];
  return [name, ...aliases].some((term) => termPattern(term).test(text));
}

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Accepts an AI question only if it is about this code: it names an
 * identifier, technology or the file, every backticked name is really in the
 * snippet, it mentions no technology the repo isn't proven to use, no number
 * that isn't in the code, no injected text, and it is short.
 */
export function checkVivaQuestion(text: string, { snippet, allowed }: { snippet: VivaSnippet; allowed: string[] }): { ok: true } | { ok: false; reason: VivaRejection } {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return { ok: false, reason: "empty" };
  if (words.length > MAX_QUESTION_WORDS) return { ok: false, reason: "too-long" };
  if (INJECTION.test(text)) return { ok: false, reason: "injection" };
  if (unknownBackticks(text, snippet).length > 0) return { ok: false, reason: "unknown-identifier" };
  const prose = text.replace(/`[^`]*`/g, " ");
  if (findUngroundedTechnologies(prose, [...allowed, ...snippet.technologies]).length > 0) return { ok: false, reason: "unknown-technology" };
  const code = new Set(codeOf(snippet).match(NUMBER) ?? []);
  if ((prose.match(NUMBER) ?? []).some((number) => !code.has(number))) return { ok: false, reason: "invented-number" };
  const base = snippet.path.split("/").pop() ?? snippet.path;
  const grounded =
    snippet.identifiers.some((name) => new RegExp(`(?<![\\w$])${escapeRegExp(name)}(?![\\w$])`).test(text)) ||
    snippet.technologies.some((name) => mentionsTechnology(text, name)) ||
    text.includes(snippet.path) ||
    text.includes(base);
  return grounded ? { ok: true } : { ok: false, reason: "ungrounded" };
}

// ---------------------------------------------------------------- questions about whole projects

/**
 * Questions that need no code excerpt, written from the report: the main
 * original repos, then areas with little public evidence. They round out a
 * session, and carry it alone when no source file could be used.
 */
export function projectQuestions(report: AnalysisResult): VivaQuestionDto[] {
  const own = report.profile.username.toLowerCase();
  const strengths = report.repositories
    .filter((repo) => repo.classification === "original" && repo.name.toLowerCase() !== own)
    .slice(0, 4)
    .map((repo) => {
      const stack = repo.technologies.slice(0, 2);
      return {
        repo: repo.name as string | null,
        focus: "strength" as const,
        question:
          stack.length > 0
            ? `Walk me through the architecture of ${repo.name}. Why ${stack.join(" and ")}, and what would you change if you rebuilt it today?`
            : `Walk me through ${repo.name}: what problem it solves, the hardest technical decision you made, and what you would change today.`,
      };
    });
  const gaps = report.insights.limitedEvidence.slice(0, 2).map((area) => ({
    repo: null,
    focus: "gap" as const,
    // The note is free text (a sentence, a noun phrase or "Area: detail"), so it is quoted, not spliced in.
    question: `The report notes this about your public code: "${area.trim().replace(/[.\s]+$/, "")}." Where have you worked on that, or how would you approach it on a team?`,
  }));
  return [...strengths.slice(0, 2), ...gaps.slice(0, 1), ...strengths.slice(2), ...gaps.slice(1)].map((item) => {
    const answerContext = answerContextFor(report, item);
    return { ...item, outline: outlineFor(item, answerContext.repoTechnologies), source: "template" as const, snippet: null, answerContext };
  });
}

/** Places in the set that go to a project question: one in the first 3, two in the first 5. */
const PROJECT_SLOTS = new Set([2, 4, 7]);

/** One set from both kinds: mostly code, and whichever kind runs out is filled from the other. */
export function mixQuestions(code: VivaQuestionDto[], projects: VivaQuestionDto[]): VivaQuestionDto[] {
  const left = { code: [...code], projects: [...projects] };
  const mixed: VivaQuestionDto[] = [];
  while (mixed.length < VIVA_MAX_QUESTIONS) {
    const [first, second] = PROJECT_SLOTS.has(mixed.length) ? [left.projects, left.code] : [left.code, left.projects];
    const next = first.shift() ?? second.shift();
    if (!next) break;
    mixed.push(next);
  }
  return mixed;
}

/** The set as plain text, for an interviewer's notes. */
export function questionsText(username: string, questions: VivaQuestionDto[]): string {
  const items = questions.map((item, index) => {
    const about = item.snippet ? ` [${item.repo}/${item.snippet.path}: ${item.snippet.url}]` : item.repo ? ` [${item.repo}]` : "";
    return `${index + 1}. ${item.question}${about}${item.outline.length > 0 ? `\n   A strong answer covers: ${item.outline.join("; ")}` : ""}`;
  });
  return `Interview questions for @${username}\n\n${items.join("\n\n")}`;
}

// ---------------------------------------------------------------- scoring an answer against the code

/** Freeze grading and follow-up inputs alongside the question so a refreshed report cannot change them. */
export function vivaAnswerContext(question: VivaQuestionDto, report?: Parameters<typeof answerContextFor>[0]): AnswerContext {
  if (question.answerContext) return question.answerContext;
  const context = report ? answerContextFor(report, question) : { technologies: [], repoTechnologies: [] };
  return { ...context, repoTechnologies: [...new Set([...context.repoTechnologies, ...(question.snippet?.technologies ?? [])])].sort() };
}

const spokenPattern = (identifier: string): RegExp => {
  const parts = identifier.replace(/([a-z0-9])([A-Z])/g, "$1 $2").split(/[\s_$-]+/).filter(Boolean);
  return new RegExp(`(?<![A-Za-z0-9])${parts.map(escapeRegExp).join("[\\s_-]*")}(?![A-Za-z0-9])`, "i");
};

/**
 * Which names from the snippet (identifiers, said as written or spoken as
 * words: "consume rate limits"; and technologies) the answer used, and the
 * share of the code it covered: three names is full marks.
 */
export function codeGrounding(transcript: string, snippet: VivaSnippet): { named: string[]; share: number } {
  const named = [
    ...snippet.identifiers.filter((name) => spokenPattern(name).test(transcript)),
    ...snippet.technologies.filter((name) => mentionsTechnology(transcript, name)),
  ];
  const possible = snippet.identifiers.length + snippet.technologies.length;
  if (possible === 0) return { named: [], share: 0 };
  return { named, share: Math.min(1, named.length / Math.min(3, possible)) };
}

/** Rule scores where the evidence score is 60% the usual evidence and 40% how much of the code the answer named. */
export function vivaRuleScores(answer: ScoredAnswer, share: number): AiScores {
  const rules = ruleScores(answer);
  if (!answer.metrics || answer.metrics.words === 0) return rules;
  return { ...rules, evidence: Math.round(0.6 * rules.evidence + 0.4 * share * 100) };
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** As `answerScores`, with AI scores (1-5, checked) moving each viva rule score by at most AI_WEIGHT. Without code (`share` null) it is `answerScores`. */
export function vivaAnswerScores(answer: ScoredAnswer, share: number | null): AiScores {
  if (share === null) return answerScores(answer);
  const rules = vivaRuleScores(answer, share);
  if (!answer.ai || !answer.metrics || answer.metrics.words === 0) return rules;
  const blend = (rule: number, ai: number) => Math.round((1 - AI_WEIGHT) * rule + AI_WEIGHT * ((clamp(Math.round(ai), 1, 5) - 1) / 4) * 100);
  return { clarity: blend(rules.clarity, answer.ai.clarity), depth: blend(rules.depth, answer.ai.depth), evidence: blend(rules.evidence, answer.ai.evidence) };
}

/** The whole session: skipped questions count as zero, `share` is null for questions without code. Overall = 30% clarity, 35% depth, 35% evidence. */
export function vivaInterviewScore(items: Array<{ answer: ScoredAnswer; share: number | null }>): InterviewScore {
  if (items.length === 0) return { overall: 0, clarity: 0, depth: 0, evidence: 0 };
  const scores = items.map((item) => vivaAnswerScores(item.answer, item.share));
  const mean = (key: keyof AiScores) => Math.round(scores.reduce((sum, item) => sum + item[key], 0) / scores.length);
  const clarity = mean("clarity");
  const depth = mean("depth");
  const evidence = mean("evidence");
  return { overall: Math.round(0.3 * clarity + 0.35 * depth + 0.35 * evidence), clarity, depth, evidence };
}

/** The rules' accuracy line: what the answer named from the code, or that it named nothing. */
export function ruleAccuracy(grounding: { named: string[] }, snippet: Pick<VivaSnippet, "technologies">): string {
  if (grounding.named.length === 0) return "The answer didn't refer to anything in the snippet.";
  const shown = grounding.named.slice(0, 3).map((name) => (snippet.technologies.includes(name) ? name : `\`${name}\``));
  const list = shown.length === 1 ? shown[0] : `${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}`;
  return `You named ${list} from the code.`;
}
