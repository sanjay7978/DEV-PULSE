/**
 * What the /trust page says about the AI and about data, as data. Every
 * guardrail names the file that enforces it (a unit test checks they exist),
 * and retention periods are passed in from the constants the code uses.
 */

export const REPO_URL = "https://github.com/sanjay7978/DEV-PULSE";
export const sourceUrl = (path: string) => `${REPO_URL}/blob/main/${path}`;

export interface Guardrail {
  feature: string;
  does: string;
  never: string;
  check: string;
  onFail: string;
  /** Files that enforce the check. */
  sources: string[];
}

export const GUARDRAILS: Guardrail[] = [
  {
    feature: "Report insights",
    does: "Writes the summary and strengths from the engine's facts.",
    never: "Sets or changes the score.",
    check: "Strengths must cite repos that exist and count; sentences naming technologies the engine didn't detect are removed.",
    onFail: "Removed; with no model, deterministic insights are written from rules.",
    sources: ["src/services/ai/grounding.ts", "src/services/ai/rules.ts"],
  },
  {
    feature: "Profile chat",
    does: "Answers questions from retrieved facts and README passages.",
    never: "Answers from memory or treats a README as proof.",
    check: "Citations to sources that weren't retrieved are stripped; an answer with no citation is flagged; README text is marked as the developer's own claim.",
    onFail: "Flagged as unsupported, or the passages are shown instead of an answer.",
    sources: ["src/services/ai/profile-chat.ts", "src/services/rag/chunks.ts"],
  },
  {
    feature: "Job requirements",
    does: "Lists the requirements in a job description.",
    never: "Sees the candidate, or decides the match.",
    check: "Every requirement must appear in the job description's text.",
    onFail: "Dropped; keyword rules extract the requirements instead.",
    sources: ["src/lib/job-match.ts", "src/services/ai/job-requirements.ts"],
  },
  {
    feature: "Resume claims",
    does: "Lists the skills and projects a resume claims.",
    never: "Judges whether a claim is true.",
    check: "Contact details are redacted first and lines addressed to AI tools are removed; each claim must appear in the resume's text.",
    onFail: "Dropped; keyword rules list skills instead.",
    sources: ["src/lib/resume-text.ts", "src/services/ai/resume-claims.ts", "src/lib/resume-check.ts"],
  },
  {
    feature: "Suggested resume lines",
    does: "Writes one resume line per project from GitHub facts.",
    never: "Invents numbers, users, technologies or sole authorship.",
    check: "Each line is checked for unknown technologies, numbers not in the facts, impact and scale words, team-repo authorship and injected text.",
    onFail: "Replaced with a template line built only from facts.",
    sources: ["src/lib/resume-lines.ts"],
  },
  {
    feature: "AI Viva",
    does: "Asks why you wrote a real snippet from your own repo, and checks whether the answer matches that code.",
    never: "Picks the code (rules do), trusts code as instructions (it is fenced as untrusted), or stores or logs your answers.",
    check: "A question must name something really in the snippet, mention no technology or number the code doesn't show, and carry no injected text.",
    onFail: "A template question built from the snippet's own names; rule-based feedback.",
    sources: ["src/lib/viva.ts", "src/services/ai/viva-questions.ts"],
  },
  {
    feature: "Mock interview feedback",
    does: "Scores answers 1–5 and quotes them back.",
    never: "Moves any score by more than 40%: rule-based scores come first.",
    check: "Quotes must be in the transcript; technologies and numbers must come from the report or the answer; injection is caught.",
    onFail: "Rule-based feedback only.",
    sources: ["src/lib/mock-interview.ts"],
  },
  {
    feature: "Show me the code",
    does: "Explains, in a line, why a snippet proves a claim.",
    never: "Chooses the code: the engine's own rules locate it.",
    check: "No technologies or numbers that aren't in the snippet; no injected text.",
    onFail: "Not stored or shown; the highlighted code speaks for itself.",
    sources: ["src/lib/proof.ts"],
  },
  {
    feature: "Repo X-ray",
    does: "Describes each architecture box in one line.",
    never: "Draws the diagram: boxes come from file paths and manifests.",
    check: "At most 20 words, only the box's technologies, numbers from its paths, no injected text.",
    onFail: "That box gets no line.",
    sources: ["src/lib/xray.ts"],
  },
];

/** Features with no AI at all. */
export const NO_AI = ["The score and every signal", "Technology detection", "Job and three-way matching", "Skill-gap roadmaps", "Constellation, Wrapped and badges"];

export interface RetentionInput {
  analysisAiHours: number;
  analysisRulesMs: number;
  analysisPartialMs: number;
  proofMs: number;
  xrayMs: number;
  vivaMs: number;
  resumeClaimsMs: number;
  resumeLinesMs: number;
  roadmapsPerUser: number;
  recruiterLinkDays: number;
}

const HOUR = 60 * 60 * 1_000;
export function duration(ms: number): string {
  const hours = ms / HOUR;
  if (hours < 1) return `${Math.round(hours * 60)} minutes`;
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"}`;
  const days = hours / 24;
  return `${days} day${days === 1 ? "" : "s"}`;
}

export interface RetentionRow {
  what: string;
  kept: string;
  detail: string;
}

export function retentionRows(input: RetentionInput): RetentionRow[] {
  return [
    { what: "Your account", kept: "Until you delete it", detail: "Name, email, picture and account id from Google." },
    { what: "Sessions", kept: "Until you log out, or 7 days", detail: "Only a SHA-256 hash of the cookie is stored. Expired rows are deleted when you next sign in." },
    { what: "Analysis history", kept: "Until you remove an entry", detail: "The profiles you looked at, with their name, picture and score. Only you see it." },
    { what: "Analysis reports", kept: `${duration(input.analysisAiHours * HOUR)} (${duration(input.analysisRulesMs)} without AI, ${duration(input.analysisPartialMs)} if GitHub's answer was incomplete)`, detail: "Then re-read from GitHub at the next analysis. Share links keep showing the last report until its owner removes it." },
    { what: "Score history", kept: "Until the profile's owner removes it", detail: "One entry per analysis: scores, technologies and which repositories earned points." },
    { what: "README passages", kept: "Until the next analysis, or removal", detail: "Text and search vectors from public READMEs, created when someone asks the profile a question." },
    { what: "Interview questions", kept: "Until the next analysis, or removal", detail: "Written from the report. Your answers are never stored." },
    { what: "Code proofs, X-rays and viva questions", kept: duration(Math.max(input.proofMs, input.xrayMs, input.vivaMs)), detail: "Public snippets and file trees, pinned to a commit." },
    { what: "Resume claims", kept: duration(input.resumeClaimsMs), detail: "The extracted list only, keyed by a hash of the text. The resume itself is never stored." },
    { what: "Suggested resume lines", kept: duration(input.resumeLinesMs), detail: "Keyed by a hash of the projects; no resume text." },
    { what: "Job requirements", kept: "No time limit", detail: "The extracted list only, keyed by a hash of the text and tied to no one. The job description itself is never stored." },
    { what: "Roadmaps", kept: `Until you delete them (${input.roadmapsPerUser} per account)`, detail: "Requirement names only, never the job description or resume." },
    { what: "Recruiter links", kept: `Stop working after ${input.recruiterLinkDays} days, or when you revoke them`, detail: "With a resume check, only its result (which skills and projects the code backs). Revoking deletes that result; deleting your account deletes the link." },
    { what: "Removed profiles", kept: "Until the owner allows reports again", detail: "The GitHub username only, to refuse new reports." },
    { what: "IP quota buckets", kept: "1 hour or 1 UTC day", detail: "Usage counters keyed by an HMAC of the normalized IP or IPv6 prefix. Visitor daily quotas also use a random cookie identifier. Expired rows are deleted during normal traffic." },
  ];
}

export const NEVER_STORED = ["Resume text or PDFs", "Job descriptions", "Mock interview answers", "Emails, tokens, cookies or IPs in logs"];
