import { EXTRA_GROUNDING_TERMS, TECH_RULES } from "@/engine/rules";
import type { AnalysisResult, JobRequirement, RequirementMatch } from "@/lib/schemas";

/**
 * Deterministic job-description matching. Requirements (extracted by an LLM
 * or by keyword rules) are mapped onto DevPulse's own vocabulary and checked
 * against the report's code evidence. No LLM sees the candidate, so nothing a
 * candidate writes can change their match. Pure and client-safe.
 */

export type Canonical =
  | { type: "technology"; name: string }
  | { type: "group"; name: string; members: string[] }
  | { type: "language"; name: string }
  | { type: "practice"; signalId: string; name: string }
  | { type: "git"; name: string }
  | { type: "undetectable"; name: string }
  | { type: "other" };

const LANGUAGES = [
  "JavaScript", "TypeScript", "Python", "Java", "Go", "C", "C++", "C#", "Rust", "Ruby", "PHP", "Kotlin", "Swift", "Scala",
  "Dart", "R", "Elixir", "Haskell", "Shell", "HTML", "CSS", "Jupyter Notebook",
];
const LANGUAGE_ALIASES: Record<string, string> = { golang: "Go", js: "JavaScript", ts: "TypeScript", bash: "Shell", "c sharp": "C#", "objective c": "Objective-C" };

/** Requirements phrased as a family of technologies; any member with code evidence satisfies them. */
const GROUPS: { name: string; phrases: string[]; members: string[] }[] = [
  { name: "Node.js", phrases: ["node.js", "nodejs", "node"], members: ["Express.js", "NestJS", "Fastify", "Hono", "Next.js", "Socket.IO"] },
  { name: "SQL databases", phrases: ["sql", "relational databases", "relational database", "rdbms"], members: ["PostgreSQL", "MySQL", "SQLite", "Prisma", "Drizzle", "SQLAlchemy", "Supabase"] },
  { name: "NoSQL databases", phrases: ["nosql"], members: ["MongoDB", "Redis", "Firebase"] },
  { name: "LLMs", phrases: ["llm", "llms", "large language models", "generative ai", "genai", "gen ai", "llm apis", "prompt engineering"], members: ["OpenAI", "Gemini", "Anthropic", "LangChain", "Vercel AI SDK", "Hugging Face"] },
  { name: "Machine learning", phrases: ["machine learning", "ml", "deep learning", "ml frameworks"], members: ["PyTorch", "TensorFlow", "scikit-learn", "Hugging Face"] },
  { name: "REST APIs", phrases: ["rest", "rest apis", "rest api", "restful apis", "restful", "api design"], members: ["Express.js", "NestJS", "Fastify", "Hono", "Django", "Flask", "FastAPI", "Next.js", "GraphQL"] },
  { name: "Cloud platforms", phrases: ["cloud", "cloud platforms", "cloud services"], members: ["AWS", "Vercel", "Netlify", "Firebase", "Supabase"] },
];

const PRACTICES: { signalId: string; name: string; phrases: string[] }[] = [
  { signalId: "tests", name: "Automated tests", phrases: ["testing", "automated testing", "unit testing", "unit tests", "integration testing", "integration tests", "test-driven development", "tdd", "e2e testing", "end-to-end testing", "test automation"] },
  { signalId: "ci", name: "Continuous integration", phrases: ["ci/cd", "ci", "cicd", "continuous integration", "continuous delivery", "continuous deployment", "github actions", "ci pipelines"] },
  { signalId: "type-safety", name: "Static typing", phrases: ["static typing", "type safety", "typed code", "strong typing"] },
  { signalId: "containers", name: "Containerization", phrases: ["containerization", "containers", "docker"] },
  { signalId: "readme-depth", name: "Documentation", phrases: ["documentation", "technical documentation", "technical writing", "writing documentation"] },
  { signalId: "live-demo", name: "Deployed projects", phrases: ["deployment", "deploying applications", "shipping to production"] },
];

const GIT_PHRASES = ["git", "github", "version control", "source control"];

/** Lowercase, drop dots/spaces/dashes so "Next.js", "NextJS" and "next js" compare equal. */
export function normalizeTerm(value: string): string {
  return value.toLowerCase().replace(/[\s._\-/]+/g, "").replace(/[^a-z0-9+#]/g, "");
}

// Normalized phrase → canonical target. Built once.
const LOOKUP = (() => {
  const map = new Map<string, Canonical>();
  const add = (phrase: string, canonical: Canonical) => {
    const key = normalizeTerm(phrase);
    if (key && !map.has(key)) map.set(key, canonical);
  };
  // Order matters: earlier entries win (practices before tools, so "Docker" means the containers signal).
  for (const practice of PRACTICES) for (const phrase of [practice.name, ...practice.phrases]) add(phrase, { type: "practice", signalId: practice.signalId, name: practice.name });
  for (const phrase of GIT_PHRASES) add(phrase, { type: "git", name: "Git" });
  for (const group of GROUPS) for (const phrase of [group.name, ...group.phrases]) add(phrase, { type: "group", name: group.name, members: group.members });
  for (const rule of TECH_RULES) for (const phrase of [rule.name, ...rule.aliases]) add(phrase, { type: "technology", name: rule.name });
  for (const language of LANGUAGES) add(language, { type: "language", name: language });
  for (const [alias, language] of Object.entries(LANGUAGE_ALIASES)) add(alias, { type: "language", name: language });
  for (const term of EXTRA_GROUNDING_TERMS) add(term, { type: "undetectable", name: term });
  return map;
})();

export function canonicalizeRequirement(requirement: Pick<JobRequirement, "name" | "kind">): Canonical {
  if (requirement.kind === "other") return { type: "other" };
  const name = requirement.name.trim();
  const direct = LOOKUP.get(normalizeTerm(name));
  if (direct) return direct;
  // "React.js experience", "PostgreSQL (or MySQL)": try the leading words.
  const words = name.split(/[\s(),/]+/).filter(Boolean);
  for (let length = Math.min(3, words.length); length >= 1; length--) {
    const hit = LOOKUP.get(normalizeTerm(words.slice(0, length).join(" ")));
    if (hit) return hit;
  }
  return requirement.kind === "language" || requirement.kind === "technology" ? { type: "undetectable", name } : { type: "other" };
}

export const LANGUAGE_DEMONSTRATED_SHARE = 5;
const MAX_REPOS = 4;

/**
 * "Jest or Playwright", "AWS, or GCP": alternatives, any one of which meets the
 * requirement. Null unless there are at least two and each maps onto something
 * DevPulse knows, so "Bachelor's or Master's" stays free text.
 */
export function alternativesOf(requirement: Pick<JobRequirement, "name" | "kind">): Array<Pick<JobRequirement, "name" | "kind">> | null {
  if (requirement.kind === "other" || !/\bor\b/i.test(requirement.name)) return null;
  const names = requirement.name
    .split(/\s*,?\s+or\s+|\s*,\s*/i)
    .map((name) => name.trim())
    .filter(Boolean);
  if (names.length < 2) return null;
  const alternatives = names.map((name) => ({ name, kind: requirement.kind }));
  const keys = alternatives.map((alternative) => canonicalizeRequirement(alternative));
  if (keys.some((canonical) => canonical.type === "other" || canonical.type === "undetectable")) return null;
  return new Set(keys.map((canonical) => ("name" in canonical ? canonical.name : ""))).size === keys.length ? alternatives : null;
}

const STATUS_RANK = { demonstrated: 0, mentioned: 1, "no-evidence": 2, "not-assessable": 3 } as const;

/** How a single requirement or skill is evidenced in a report. Shared with the resume check. */
export function matchOne(requirement: JobRequirement, report: AnalysisResult): RequirementMatch {
  const alternatives = alternativesOf(requirement);
  if (alternatives) {
    // The best of the alternatives counts; the requirement keeps its own name.
    const best = alternatives
      .map((alternative) => matchOne({ ...requirement, ...alternative }, report))
      .sort((a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status])[0];
    const note = best.status === "demonstrated" ? best.note : `${best.note}; any one of ${alternatives.map((alternative) => alternative.name).join(", ")} counts`;
    return { ...best, ...requirement, note };
  }
  const canonical = canonicalizeRequirement(requirement);
  const base = { ...requirement };
  const technologies = new Map(report.technologies.map((technology) => [technology.name.toLowerCase(), technology]));

  switch (canonical.type) {
    case "technology": {
      const found = technologies.get(canonical.name.toLowerCase());
      if (found?.strength === "strong") {
        return { ...base, status: "demonstrated", matchedAs: canonical.name, repos: found.repos.slice(0, MAX_REPOS), note: `Code evidence in ${found.repos.length} repo${found.repos.length === 1 ? "" : "s"}` };
      }
      if (found) return { ...base, status: "mentioned", matchedAs: canonical.name, repos: found.repos.slice(0, MAX_REPOS), note: "Only mentioned in READMEs or topics" };
      return { ...base, status: "no-evidence", matchedAs: canonical.name, repos: [], note: "No public code evidence" };
    }
    case "group": {
      const strong = canonical.members.map((member) => technologies.get(member.toLowerCase())).filter((technology) => technology?.strength === "strong");
      if (strong.length > 0) {
        const repos = [...new Set(strong.flatMap((technology) => technology!.repos))];
        return { ...base, status: "demonstrated", matchedAs: canonical.name, repos: repos.slice(0, MAX_REPOS), note: `Via ${strong.map((technology) => technology!.name).join(", ")}` };
      }
      const weak = canonical.members.map((member) => technologies.get(member.toLowerCase())).filter(Boolean);
      if (weak.length > 0) return { ...base, status: "mentioned", matchedAs: canonical.name, repos: [], note: `Only mentioned: ${weak.map((technology) => technology!.name).join(", ")}` };
      return { ...base, status: "no-evidence", matchedAs: canonical.name, repos: [], note: "No public code evidence" };
    }
    case "language": {
      const share = Object.entries(report.languageShare).find(([language]) => language.toLowerCase() === canonical.name.toLowerCase())?.[1] ?? 0;
      const repos = (technologies.get(canonical.name.toLowerCase())?.repos ?? report.repositories.filter((repo) => repo.language === canonical.name).map((repo) => repo.name)).slice(0, MAX_REPOS);
      if (share >= LANGUAGE_DEMONSTRATED_SHARE) return { ...base, status: "demonstrated", matchedAs: canonical.name, repos, note: `${share}% of code` };
      if (share > 0) return { ...base, status: "mentioned", matchedAs: canonical.name, repos, note: `Small share of code (${share}%)` };
      return { ...base, status: "no-evidence", matchedAs: canonical.name, repos: [], note: "Not among this profile's languages" };
    }
    case "practice": {
      const signal = report.scoring.categories.flatMap((category) => category.signals).find((item) => item.id === canonical.signalId);
      const repos = [...new Set((signal?.evidence ?? []).map((item) => item.repo).filter((repo) => repo !== "(profile)"))];
      if (signal && signal.points > 0) {
        return { ...base, status: "demonstrated", matchedAs: canonical.name, repos: repos.slice(0, MAX_REPOS), note: `${signal.label}: ${repos.length} repo${repos.length === 1 ? "" : "s"}` };
      }
      return { ...base, status: "no-evidence", matchedAs: canonical.name, repos: [], note: `No ${canonical.name.toLowerCase()} found in public repos` };
    }
    case "git": {
      const original = report.repoStats.original;
      return original > 0
        ? { ...base, status: "demonstrated", matchedAs: "Git", repos: [], note: `${original} original public repo${original === 1 ? "" : "s"}` }
        : { ...base, status: "no-evidence", matchedAs: "Git", repos: [], note: "No original public repositories" };
    }
    case "undetectable":
      return { ...base, status: "not-assessable", matchedAs: canonical.name, repos: [], note: "DevPulse can't detect this from repository structure yet" };
    case "other":
      return { ...base, status: "not-assessable", matchedAs: null, repos: [], note: "Experience, education, and soft skills can't be verified from GitHub" };
  }
}

export const WEIGHT = { required: 2, preferred: 1 } as const;
const CREDIT = { demonstrated: 1, mentioned: 0.25, "no-evidence": 0, "not-assessable": 0 } as const;

/** Identity of a requirement after canonicalization ("ReactJS" and "React" share one). */
export function requirementKey(requirement: Pick<JobRequirement, "name" | "kind">): string {
  const alternatives = alternativesOf(requirement);
  if (alternatives) return `any:${alternatives.map((alternative) => requirementKey(alternative)).sort().join("|")}`;
  const canonical = canonicalizeRequirement(requirement);
  return canonical.type === "other" ? `other:${normalizeTerm(requirement.name)}` : `${canonical.type}:${canonical.name}`;
}

/** Merges requirements that map to the same thing; "required" wins over "preferred". */
export function dedupeRequirements(requirements: JobRequirement[]): JobRequirement[] {
  const byKey = new Map<string, JobRequirement>();
  for (const requirement of requirements) {
    const key = requirementKey(requirement);
    const existing = byKey.get(key);
    if (!existing) byKey.set(key, requirement);
    else if (existing.importance === "preferred" && requirement.importance === "required") byKey.set(key, { ...existing, importance: "required" });
  }
  return [...byKey.values()];
}

export function matchJob(requirements: JobRequirement[], report: AnalysisResult) {
  const matches = dedupeRequirements(requirements).map((requirement) => matchOne(requirement, report));
  const assessable = matches.filter((match) => match.status !== "not-assessable");
  const total = assessable.reduce((sum, match) => sum + WEIGHT[match.importance], 0);
  const earned = assessable.reduce((sum, match) => sum + WEIGHT[match.importance] * CREDIT[match.status], 0);
  const required = assessable.filter((match) => match.importance === "required");

  matches.sort((a, b) => (a.importance === b.importance ? 0 : a.importance === "required" ? -1 : 1) || STATUS_RANK[a.status] - STATUS_RANK[b.status]);

  return {
    fitScore: total > 0 ? Math.round((earned / total) * 100) : null,
    required: { demonstrated: required.filter((match) => match.status === "demonstrated").length, assessable: required.length },
    requirements: matches,
  };
}

// ---------------------------------------------------------------------------
// Keyword extraction (used without an LLM) and grounding of LLM extractions.

/** Words that are only technologies when capitalized ("Go", "Express", "Rust"…), or too short to match safely. */
const CASE_SENSITIVE = new Set(["go", "express", "rust", "swift", "ruby", "dart", "spark", "flask", "rails", "next", "jest", "node", "rest", "react", "cloud", "ml", "ci", "sql", "git", "github", "llm", "llms"]);

/** The usual capitalization of case-sensitive terms. */
const CASE_DISPLAY: Record<string, string> = {
  go: "Go", express: "Express", rust: "Rust", swift: "Swift", ruby: "Ruby", dart: "Dart", spark: "Spark", flask: "Flask", rails: "Rails",
  next: "Next", jest: "Jest", node: "Node", rest: "REST", react: "React", cloud: "Cloud", ml: "ML", ci: "CI", sql: "SQL",
  git: "Git", github: "GitHub", llm: "LLM", llms: "LLMs",
};

/**
 * Whole-term pattern: separators are optional ("Next.js" matches "NextJS" and
 * "next js") and the term can't be part of a longer word ("Java" doesn't
 * match "JavaScript"). Ambiguous words are case-sensitive ("Go", not "go").
 */
const NOT_FOLLOWED_BY: Record<string, string> = { react: "(?![\\s-]*[Nn]ative\\b)" };

export function termPattern(term: string): RegExp {
  const chunks = term.split(/[\s._\-/]+/).filter(Boolean).map((chunk) => chunk.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const caseSensitive = CASE_SENSITIVE.has(term.toLowerCase()) || normalizeTerm(term).length <= 2;
  // "React" must not match "React Native" (a different framework).
  const notFollowedBy = NOT_FOLLOWED_BY[normalizeTerm(term)] ?? "";
  return new RegExp(`(?<![A-Za-z0-9+#])${chunks.join("[\\s._\\-/]*")}(?![A-Za-z0-9+#])${notFollowedBy}`, caseSensitive ? "" : "i");
}

interface Phrase {
  text: string;
  kind: JobRequirement["kind"];
  pattern: RegExp;
  /** An ordinary English word too ("Express", "Go"): capitalized only because it starts a sentence doesn't count. */
  ambiguous: boolean;
}

const ENGLISH_WORDS = new Set(["go", "express", "rust", "swift", "ruby", "dart", "spark", "flask", "rails", "next", "jest", "node", "react", "cloud"]);

const PHRASES: Phrase[] = (() => {
  const items: { text: string; kind: JobRequirement["kind"] }[] = [];
  for (const practice of PRACTICES) for (const phrase of practice.phrases) items.push({ text: phrase, kind: "practice" });
  for (const group of GROUPS) for (const phrase of group.phrases) items.push({ text: phrase, kind: "technology" });
  for (const rule of TECH_RULES) for (const alias of [rule.name, ...rule.aliases]) items.push({ text: alias, kind: "technology" });
  for (const language of LANGUAGES) if (language.length > 1) items.push({ text: language, kind: "language" });
  items.push({ text: "Golang", kind: "language" });
  for (const term of EXTRA_GROUNDING_TERMS) items.push({ text: term, kind: "technology" });
  items.push({ text: "Git", kind: "practice" });

  return items.map((item) => {
    // Case-sensitive words must match their usual capitalization ("REST", "CI", "Node", "SQL", "LLMs").
    const display = CASE_SENSITIVE.has(item.text.toLowerCase()) ? CASE_DISPLAY[item.text.toLowerCase()] ?? item.text : item.text;
    return { text: display, kind: item.kind, pattern: termPattern(display), ambiguous: ENGLISH_WORDS.has(item.text.toLowerCase()) };
  });
})();

const PREFERRED_HEADING = /\b(nice[\s-]to[\s-]haves?|preferred|bonus|good[\s-]to[\s-]have|desirable|pluses|extra credit)\b/i;
const REQUIRED_HEADING = /\b(requirements|required|must[\s-]haves?|qualifications|what you('ll)? (need|bring)|you have|skills)\b/i;
const INLINE_PREFERRED = /\b(preferred|a plus|nice to have|bonus|is a plus|ideally)\b/i;

/** Keyword extraction: every known technology, language, or practice mentioned in the JD. */
export function extractRequirementsByRules(jobDescription: string): JobRequirement[] {
  const found: JobRequirement[] = [];
  let section: "required" | "preferred" = "required";

  for (const line of jobDescription.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    // A short line (or one ending in ":") that names a section switches the default importance.
    const isHeading =
      !/^[-*•·\d]/.test(trimmed) && trimmed.length <= 60 && (trimmed.endsWith(":") || !/[.!?]$/.test(trimmed)) && trimmed.split(/\s+/).length <= 7;
    if (isHeading && PREFERRED_HEADING.test(trimmed)) section = "preferred";
    else if (isHeading && REQUIRED_HEADING.test(trimmed)) section = "required";

    const importance = section === "preferred" || INLINE_PREFERRED.test(trimmed) ? "preferred" : "required";
    const hits: Array<{ start: number; end: number; requirement: JobRequirement }> = [];
    for (const phrase of PHRASES) {
      const hit = phrase.pattern.exec(trimmed);
      if (!hit) continue;
      if (phrase.ambiguous && /[.!?]["')\]]?\s+$/.test(trimmed.slice(0, hit.index))) continue;
      // Name keyword matches by what they map to ("ci/cd" → "Continuous integration").
      const canonical = canonicalizeRequirement({ name: phrase.text, kind: phrase.kind });
      hits.push({ start: hit.index, end: hit.index + hit[0].length, requirement: { name: "name" in canonical ? canonical.name : phrase.text, importance, kind: phrase.kind } });
    }
    // A name and its alias can hit the same words: keep one hit per span.
    const spans = new Map<string, (typeof hits)[number]>();
    for (const hit of hits) if (!spans.has(`${hit.start}:${hit.end}`)) spans.set(`${hit.start}:${hit.end}`, hit);
    const ordered = [...spans.values()].sort((a, b) => a.start - b.start);
    // "Jest or Playwright" on one line is one requirement with alternatives, not two.
    for (let index = 0; index < ordered.length; index++) {
      const hit = ordered[index];
      const previous = found.at(-1);
      const gap = index > 0 ? trimmed.slice(ordered[index - 1].end, hit.start) : "";
      if (previous && index > 0 && /^\s*,?\s*or\s+$/i.test(gap) && previous.kind === hit.requirement.kind) {
        found[found.length - 1] = { ...previous, name: `${previous.name} or ${hit.requirement.name}` };
      } else {
        found.push(hit.requirement);
      }
    }
  }
  return dedupeRequirements(found);
}

/**
 * Keeps only extracted requirements that actually appear in the job
 * description, so the model can't invent requirements. Named things must
 * appear verbatim (or via a known alias); free-text requirements ("3+ years
 * of experience") must share most of their words with the JD.
 */
export function groundRequirements(requirements: JobRequirement[], jobDescription: string): { kept: JobRequirement[]; dropped: JobRequirement[] } {
  const text = jobDescription.toLowerCase();
  const kept: JobRequirement[] = [];
  const dropped: JobRequirement[] = [];

  for (const requirement of requirements) {
    const canonical = canonicalizeRequirement(requirement);
    let present: boolean;
    if (canonical.type === "other") {
      const words = requirement.name.toLowerCase().match(/[a-z0-9+#]{3,}/g) ?? [];
      const hits = words.filter((word) => text.includes(word)).length;
      present = words.length > 0 && hits / words.length >= 0.6;
    } else {
      present = mentionsRequirement(requirement, jobDescription);
    }
    (present ? kept : dropped).push(requirement);
  }
  return { kept, dropped };
}

/** Whether `text` names a (non-"other") requirement, by its name or any alias of what it maps to. Whole terms only. */
export function mentionsRequirement(requirement: Pick<JobRequirement, "name" | "kind">, text: string): boolean {
  const canonical = canonicalizeRequirement(requirement);
  if (canonical.type === "other") return false;
  const candidates = [requirement.name, ...aliasesFor(canonical)];
  return candidates.some((candidate) => {
    const display = CASE_DISPLAY[candidate.toLowerCase()] ?? candidate;
    return normalizeTerm(candidate).length >= 1 && (termPattern(candidate).test(text) || termPattern(display).test(text));
  });
}

function aliasesFor(canonical: Canonical): string[] {
  switch (canonical.type) {
    case "technology":
      return TECH_RULES.find((rule) => rule.name === canonical.name)?.aliases ?? [];
    case "group":
      return [canonical.name, ...(GROUPS.find((group) => group.name === canonical.name)?.phrases ?? [])];
    case "practice":
      return PRACTICES.find((practice) => practice.signalId === canonical.signalId)?.phrases ?? [];
    case "language":
      return [canonical.name, ...Object.entries(LANGUAGE_ALIASES).filter(([, language]) => language === canonical.name).map(([alias]) => alias)];
    case "git":
      return GIT_PHRASES;
    case "undetectable":
      return [canonical.name];
    case "other":
      return [];
  }
}
