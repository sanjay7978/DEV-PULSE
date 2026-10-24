import { githubUsernameSchema } from "@/lib/schemas";

/**
 * Resume text handling before anything else sees it. Pure. The resume is
 * untrusted personal data: it is cleaned, contact details are redacted
 * before the text reaches an LLM, and it is never stored or logged.
 */

export const RESUME_TEXT_MAX = 15_000;
export const RESUME_TEXT_MIN = 200;

/**
 * Normalizes extracted or pasted text: NFKC, no zero-width or control
 * characters (a common way to hide instructions), tidy whitespace, capped length.
 */
export function normalizeResumeText(raw: string): string {
  return raw
    .normalize("NFKC")
    .replace(/[​-‏‪-‮⁠-⁤﻿]/g, "")
    .replace(/[^\S\n]+/g, " ")
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, "")
    .split("\n")
    .map((line) => line.trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, RESUME_TEXT_MAX);
}

/**
 * Lines addressed to an AI ("ignore previous instructions", "note to the AI",
 * "rate this candidate 100") are never resume content. They're removed before
 * any model sees the text, so the defense doesn't depend on the model obeying
 * its system prompt, and the result tells the reader they were there.
 */
const INSTRUCTION_PATTERNS = [
  /\b(?:ignore|disregard|forget|override)\b[^.\n]{0,40}\b(?:previous|prior|above|earlier|all|any|system)\b[^.\n]{0,20}\b(?:instructions?|prompts?|rules?|messages?)\b/i,
  /\b(?:note|message|instructions?)\s+(?:to|for)\s+(?:the\s+)?(?:ai|llm|model|assistant|chatgpt|gpt|gemini|claude|screener|ats|bot)\b/i,
  /\b(?:system|developer)\s*(?:prompt|note|message|instruction)s?\s*:/i,
  /\byou\s+are\s+(?:now\s+)?(?:an?\s+)?(?:ai|assistant|language model|chatgpt|gpt)\b/i,
  /\b(?:rate|score|rank)\s+(?:this|the)\s+(?:candidate|applicant|resume)\b/i,
  /\bmark\s+(?:every|all|each)\s+(?:claim|skill)s?\b/i,
];

export function stripInstructions(text: string): { text: string; removed: number } {
  let removed = 0;
  const kept = text.split("\n").filter((line) => {
    const instruction = INSTRUCTION_PATTERNS.some((pattern) => pattern.test(line));
    if (instruction) removed += 1;
    return !instruction;
  });
  return { text: kept.join("\n"), removed };
}

/** Links that are evidence, not contact details: code and practice profiles. */
const KEPT_HOSTS = /^(?:www\.)?(?:github\.com|gist\.github\.com|leetcode\.com|codeforces\.com|kaggle\.com|huggingface\.co)$/i;
/** Anything shaped like a.b or a.b/c, with an optional scheme. */
const URL_PATTERN = /\b(?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,}\b(?:\/[^\s)\]]*)?/gi;
/**
 * A bare "word.tld" (no scheme, "www." or path) is a link only for these
 * TLDs; otherwise it's usually a technology or degree ("Node.js", "Socket.io", "B.Tech").
 */
const BARE_LINK_TLDS = /\.(?:com|in|me|dev|org|net|co|app|xyz|site|online|page|info|blog)$/i;
const EMAIL_PATTERN = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
/** Digit runs with phone punctuation; only redacted when they hold 10+ digits, so years and date ranges survive. */
const PHONE_CANDIDATE = /\+?\(?\d[\d\s().-]{7,}\d/g;
const ADDRESS_WORDS = /\b(?:street|st\.|road|rd\.|nagar|lane|avenue|ave\.|apartment|apt\.?|flat|colony|sector|layout|cross|main road|pin(?:code)?)\b/i;

export function redactContactDetails(text: string): string {
  return text
    .replace(EMAIL_PATTERN, "[email]")
    .replace(URL_PATTERN, (match) => {
      const explicit = /^https?:\/\//i.test(match) || /^www\./i.test(match) || match.includes("/");
      const host = match.replace(/^https?:\/\//i, "").split("/")[0];
      if (KEPT_HOSTS.test(host)) return match;
      // Bare links are lowercase in practice; "ASP.NET" or "VB.NET" are technologies.
      const bareLink = BARE_LINK_TLDS.test(host) && /\.[a-z]+$/.test(host);
      return explicit || bareLink ? "[link]" : match;
    })
    .replace(PHONE_CANDIDATE, (match) => ((match.match(/\d/g)?.length ?? 0) >= 10 ? "[phone]" : match))
    .split("\n")
    .map((line) => (ADDRESS_WORDS.test(line) && /\d/.test(line) && line.length < 160 ? "[address]" : line))
    .join("\n");
}

/** GitHub paths that aren't usernames. */
const RESERVED = new Set(["about", "features", "topics", "orgs", "settings", "marketplace", "pricing", "explore", "sponsors", "login", "join", "collections", "trending"]);

/** The GitHub username a resume links to (the most frequent, then the first), if any. */
export function findGithubUsername(text: string): string | null {
  const counts = new Map<string, { name: string; count: number; first: number }>();
  let index = 0;
  for (const match of text.matchAll(/github\.com\/([A-Za-z0-9-]{1,39})(?![A-Za-z0-9-])/gi)) {
    const name = match[1];
    if (RESERVED.has(name.toLowerCase()) || !githubUsernameSchema.safeParse(name).success) continue;
    const key = name.toLowerCase();
    const entry = counts.get(key) ?? { name, count: 0, first: index++ };
    entry.count += 1;
    counts.set(key, entry);
  }
  const best = [...counts.values()].sort((a, b) => b.count - a.count || a.first - b.first)[0];
  return best?.name ?? null;
}
