import { SECRET_PATTERNS } from "@/engine/evidence";
import { normalizePythonName } from "@/engine/facts";
import type { TechRule } from "@/engine/rules";
import { type CommitMoment, isTestFile, MANIFESTS, type MilestoneKey, techRule } from "@/lib/milestones";
import { npmNameMatches } from "@/lib/proof";

/**
 * The commit behind a milestone: its own message, and a few of its real lines
 * that show what arrived. Pure. Everything here was written by a GitHub user,
 * so it is only ever plain text, and anything that could hold a secret, or
 * isn't code a person wrote, is left out: no snippet is better than a bad one.
 */

export const MIN_MOMENT_LINES = 3;
export const MAX_MOMENT_LINES = 8;
const MAX_LINE = 160;
const MAX_MESSAGE = 140;
/** Starting points tried in one file before giving up on it. */
const MAX_STARTS = 6;

export interface CommitPatch {
  filename: string;
  status: string;
  /** Missing for binary files and diffs GitHub finds too large. */
  patch?: string;
}

interface PatchLine {
  /** Line number in the file after the commit. */
  n: number;
  text: string;
  added: boolean;
}

/** The file's lines after the commit, as far as the diff shows them. Removed lines are left out. */
export function parsePatch(patch: string): PatchLine[] {
  const lines: PatchLine[] = [];
  let n = 0;
  for (const raw of patch.split("\n")) {
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(raw);
    if (hunk) n = Number(hunk[1]);
    else if (n > 0 && (raw.startsWith("+") || raw.startsWith(" "))) lines.push({ n: n++, text: raw.slice(1).replace(/\r$/, ""), added: raw.startsWith("+") });
  }
  return lines;
}

// ---------------------------------------------------------------- safety

const LOCKFILE = /(^|[-.])lock(b|\.\w+)?$|^(npm-shrinkwrap\.json|go\.sum|pnpm-lock\.yaml|package-lock\.json)$/i;
const GENERATED_PATH = /(^|\/)(node_modules|dist|build|out|vendor|\.next|coverage|__generated__|generated|__snapshots__)\/|\.(min|bundle|generated|g)\.\w+$|\.(map|snap)$/i;
export const GENERATED_TEXT = /@generated|\b(auto-?generated|do not edit)\b/i;

/** Files no snippet may come from, whatever they contain. */
export function isBlockedPath(path: string): boolean {
  const name = path.split("/").pop() ?? "";
  return /^\.env/i.test(name) || /\.(env|pem|key|p12|pfx|crt)$/i.test(name) || LOCKFILE.test(name) || GENERATED_PATH.test(path);
}

const URL_WITH_LOGIN = /:\/\/[^/\s"'`]*[^/\s"'`]@/;
/** A name like PASSWORD or api_key given a literal value. References such as `${{ secrets.X }}` or `process.env.X` aren't literals. */
const ASSIGNED_SECRET = /[\w-]*(?:passw(?:or)?d|passwd|secret|token|api[_-]?key|private[_-]?key|access[_-]?key|credential)[\w-]*["']?\s*[:=]\s*["'`]?(?!\$|process\.|os\.|env\.|secrets\.|(?:true|false|null|none|undefined|read|write)\b)([^\s"'`,;]{4,})/i;
const LONG_HEX = /(?<![@\w])[0-9a-f]{32,}\b/i;

function looksRandom(text: string): boolean {
  return (text.match(/[A-Za-z0-9_+/=-]{28,}/g) ?? []).some((run) => /[a-z]/.test(run) && /[A-Z]/.test(run) && /\d/.test(run));
}

/** Whether text may hold a secret. Errs towards yes. Pinned action versions (`uses: x@<sha>`) are fine. */
export function mayHoldSecret(text: string, kind: "code" | "manifest" | "message" = "code"): boolean {
  if (SECRET_PATTERNS.some(({ pattern }) => pattern.test(text)) || URL_WITH_LOGIN.test(text) || LONG_HEX.test(text) || looksRandom(text)) return true;
  // Package names ("jsonwebtoken": "^9.0.0") aren't secrets, and "fix token: refresh it" is a sentence.
  if (kind === "manifest") return false;
  const value = ASSIGNED_SECRET.exec(text)?.[1];
  return value !== undefined && (kind === "code" || /\d/.test(value));
}

// Control characters, zero-width characters and direction overrides can make text read differently from what it is.
const INVISIBLE = new RegExp("[\\u0000-\\u0008\\u000b-\\u001f\\u007f-\\u009f\\u200b-\\u200f\\u2028-\\u202e\\u2060-\\u2069\\ufeff]");

/** A commit's first line as plain text; null when it is empty or may hold a secret. */
export function cleanMessage(message: string): string | null {
  const line = (message.split(/\r?\n/).find((item) => item.trim()) ?? "").replace(new RegExp(INVISIBLE.source, "g"), "").replace(/\s+/g, " ").trim();
  if (!line || mayHoldSecret(line, "message")) return null;
  const characters = [...line];
  return characters.length > MAX_MESSAGE ? `${characters.slice(0, MAX_MESSAGE - 1).join("").trimEnd()}…` : line;
}

// ---------------------------------------------------------------- picking lines

type Shown = PatchLine & { hit: boolean };

/** The hits with the lines around them, until there is enough to read. Jumps between line numbers stay visible. */
function around(lines: PatchLine[], isHit: (line: PatchLine) => boolean): Shown[] {
  const byNumber = new Map(lines.map((line) => [line.n, line]));
  const hits = lines.filter((line) => line.added && isHit(line)).slice(0, MAX_MOMENT_LINES - 2).map((line) => line.n);
  const keep = new Set(hits);
  for (let distance = 1; hits.length > 0 && distance <= 3; distance += 1) {
    for (const n of hits.flatMap((hit) => [hit - distance, hit + distance])) if (byNumber.has(n) && keep.size < Math.max(5, hits.length + 2)) keep.add(n);
  }
  return [...keep].sort((a, b) => a - b).map((n) => ({ ...byNumber.get(n)!, hit: hits.includes(n) }));
}

/** Up to eight lines in a row from a starting line, without blank lines at the end. */
function from(lines: PatchLine[], start: number, isHit: (line: PatchLine) => boolean): Shown[] {
  const run: Shown[] = [];
  for (let index = start; index < lines.length && run.length < MAX_MOMENT_LINES; index += 1) {
    if (run.length > 0 && lines[index].n !== run.at(-1)!.n + 1) break;
    run.push({ ...lines[index], hit: lines[index].added && isHit(lines[index]) });
  }
  while (run.length > 0 && !run.at(-1)!.text.trim()) run.pop();
  return run;
}

const starts = (lines: PatchLine[], pattern: RegExp) => lines.flatMap((line, index) => (line.added && pattern.test(line.text) ? [index] : [])).slice(0, MAX_STARTS);

const TEST_START = /^\s*(?:(?:it|test)(?:\.\w+)*\s*\(|(?:async\s+)?def test_|func Test|@Test\b)/;
const RUN_LINE = /^\s*-?\s*(?:run|uses):/;
const CHECK_STEP = /^\s*-?\s*run:.*\b(?:test|pytest|jest|vitest|lint|build|check)\b/i;
const VERSION = /^(?:[\^~<>=v\s]*\d|\*$|latest$|next$|workspace:|npm:|file:|link:|github:|git)/;

function declaresLine(rules: TechRule[], manifest: string, text: string): boolean {
  if (manifest === "package.json") {
    const entry = /^\s*"([^"]+)"\s*:\s*"([^"]*)"/.exec(text);
    return entry !== null && VERSION.test(entry[2]) && rules.some((rule) => npmNameMatches(rule, entry[1]));
  }
  if (/^\s*#/.test(text)) return false;
  const names = manifest === "requirements.txt" ? [text.trim().split(/[\s<>=!~;[@]/)[0]] : [...[...text.matchAll(/["']([A-Za-z0-9_.-]+)/g)].map((match) => match[1]), /^\s*([A-Za-z0-9_.-]+)\s*=/.exec(text)?.[1] ?? ""];
  return names.some((name) => name && rules.some((rule) => (rule.python ?? []).includes(normalizePythonName(name))));
}

const baseName = (path: string) => path.split("/").pop() ?? "";
const isWorkflow = (path: string) => /^\.github\/workflows\/[^/]+\.ya?ml$/i.test(path);

/** Every set of lines that would show these milestones, best first. */
function* candidates(keys: MilestoneKey[], files: Array<{ path: string; status: string; lines: PatchLine[] }>): Generator<{ path: string; lines: Shown[] }> {
  const rules = keys.flatMap((key) => techRule(key) ?? []);
  if (rules.length > 0) {
    for (const { path, lines } of files.filter((file) => (MANIFESTS as readonly string[]).includes(baseName(file.path)))) {
      yield { path, lines: around(lines, (line) => declaresLine(rules, baseName(path), line.text)) };
    }
    const configs = new Set(rules.flatMap((rule) => rule.files ?? []).map((name) => name.toLowerCase()));
    for (const { path, lines } of files.filter((file) => file.status === "added" && configs.has(baseName(file.path).toLowerCase()))) {
      const first = lines.findIndex((line) => line.text.trim() && !/^\s*(?:#|\/\/|\/?\*)/.test(line.text));
      if (first >= 0) yield { path, lines: from(lines, first, (line) => line.n === lines[first].n) };
    }
    const patterns = rules.flatMap((rule) => rule.workflow ?? []);
    for (const { path, lines } of files.filter((file) => isWorkflow(file.path))) yield { path, lines: around(lines, (line) => patterns.some((pattern) => pattern.test(line.text))) };
  }
  if (keys.includes("tests")) {
    for (const { path, lines } of files.filter((file) => isTestFile(file.path))) for (const start of starts(lines, TEST_START)) yield { path, lines: from(lines, start, (line) => TEST_START.test(line.text)) };
  }
  if (keys.includes("ci")) {
    for (const { path, lines } of files.filter((file) => isWorkflow(file.path))) {
      // The step that checks something, with the steps before it; else how the file begins.
      for (const start of starts(lines, CHECK_STEP)) yield { path, lines: from(lines, Math.max(0, start - 4), (line) => RUN_LINE.test(line.text)) };
      yield { path, lines: from(lines, 0, (line) => /^on:/.test(line.text)) };
    }
  }
}

/** Whether one line of code can be shown: short enough to read, nothing invisible, nothing like a secret. */
export const isShowable = (text: string, kind: "code" | "manifest" = "code"): boolean => text.length <= MAX_LINE && !INVISIBLE.test(text) && !mayHoldSecret(text, kind);

/** The lines before the first one that can't be shown, so nothing is ever cut out of the middle unseen. */
function safeStart(path: string, lines: Shown[]): Shown[] {
  const kind = (MANIFESTS as readonly string[]).includes(baseName(path)) ? "manifest" : "code";
  const unsafe = lines.findIndex((line) => !isShowable(line.text, kind));
  return unsafe < 0 ? lines : lines.slice(0, unsafe);
}

/** What the card shows of a commit: its message, and the lines that added `keys` when some can be shown safely. */
export function pickMoment(keys: MilestoneKey[], message: string, patches: CommitPatch[]): CommitMoment {
  const files = patches
    .filter((file) => file.patch && !isBlockedPath(file.filename))
    // A file with a key anywhere in its diff, or written by a tool, isn't shown at all.
    .filter((file) => !SECRET_PATTERNS.some(({ pattern }) => pattern.test(file.patch!)) && !GENERATED_TEXT.test(file.patch!.slice(0, 600)))
    .map((file) => ({ path: file.filename, status: file.status, lines: parsePatch(file.patch!) }))
    .sort((a, b) => a.path.split("/").length - b.path.split("/").length || a.path.localeCompare(b.path));
  for (const { path, lines: found } of candidates(keys, files)) {
    const lines = safeStart(path, found);
    if (lines.length < MIN_MOMENT_LINES || !lines.some((line) => line.hit)) continue;
    return { message: cleanMessage(message), snippet: { path, lines: lines.map(({ n, text, hit }) => ({ n, text, hit })) } };
  }
  return { message: cleanMessage(message), snippet: null };
}
