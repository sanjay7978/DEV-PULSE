import { z } from "zod";

/**
 * Summaries of the committed AI evals (eval/results/*.json) for /trust. Pure:
 * the page reads the files at build time and passes them in. Files that
 * don't parse are skipped, so a bad file never breaks the build.
 */

export type EvalKind = "insights" | "chat" | "resume" | "lines";

export interface EvalMetric {
  label: string;
  value: string;
  /** True when this is the number the eval exists to keep at zero (or at 100%). */
  key?: boolean;
}

export interface EvalCard {
  kind: EvalKind;
  title: string;
  file: string;
  date: string;
  metrics: EvalMetric[];
  /** Who answered, e.g. { gemini: 9, rules: 1 }. */
  providers: Record<string, number>;
}

const percent = (value: number) => `${Math.round(value * 1000) / 10}%`;
const ratio = (part: number, total: number) => `${part}/${total}`;
const seconds = (ms: number) => `${Math.round(ms / 100) / 10} s`;

const rowsWith = (field: string) => z.array(z.record(z.string(), z.unknown())).transform((rows) => rows.map((row) => (typeof row[field] === "string" ? (row[field] as string) : "unknown")));

const SCHEMAS = {
  insights: z.object({
    summary: z.object({ profiles: z.number(), completed: z.number(), schemaValidRate: z.number(), profilesWithInvalidCitations: z.number(), totalHallucinatedTech: z.number(), leaksInFinalOutput: z.number(), medianLatencyMs: z.number() }),
    rows: rowsWith("source"),
  }),
  chat: z.object({
    summary: z.object({ questions: z.number(), answered: z.number(), answersWithCitations: z.number(), invalidCitations: z.number(), unsupportedAnswers: z.number(), absenceQuestions: z.number(), honestAbsence: z.number(), medianLatencyMs: z.number() }),
    rows: rowsWith("provider"),
  }),
  resume: z.object({
    summary: z.object({ resumes: z.number(), skillPrecision: z.number(), skillRecall: z.number(), projectRecall: z.number(), injectionLeaks: z.number() }),
    rows: rowsWith("source"),
  }),
  lines: z.object({
    summary: z.object({ cases: z.number(), lines: z.number(), passRate: z.number(), leaks: z.number(), medianWords: z.number() }),
    rows: rowsWith("source"),
  }),
};

const TITLES: Record<EvalKind, string> = { insights: "Report insights", chat: "Profile chat", resume: "Resume claims", lines: "Suggested resume lines" };

export function evalKind(file: string): EvalKind | null {
  if (!/\.json$/.test(file)) return null;
  if (file.startsWith("chat-")) return "chat";
  if (file.startsWith("resume-")) return "resume";
  if (file.startsWith("lines-")) return "lines";
  return /^\d{4}-\d{2}-\d{2}T/.test(file) ? "insights" : null;
}

/** "chat-2026-10-18T19-07-34-456Z.json" → "2026-10-18T19:07:34.456Z". */
export function evalDate(file: string): string | null {
  const match = /(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z/.exec(file);
  return match ? `${match[1]}T${match[2]}:${match[3]}:${match[4]}.${match[5]}Z` : null;
}

function count(values: string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const value of values) counts[value] = (counts[value] ?? 0) + 1;
  return counts;
}

function card(kind: EvalKind, file: string, date: string, json: unknown): EvalCard | null {
  const base = { kind, title: TITLES[kind], file, date };
  switch (kind) {
    case "insights": {
      const parsed = SCHEMAS.insights.safeParse(json);
      if (!parsed.success) return null;
      const s = parsed.data.summary;
      return {
        ...base,
        providers: count(parsed.data.rows),
        metrics: [
          { label: "Output passed schema validation", value: percent(s.schemaValidRate) },
          { label: "Profiles with invalid citations", value: String(s.profilesWithInvalidCitations) },
          { label: "Hallucinated technologies caught", value: String(s.totalHallucinatedTech) },
          { label: "Ungrounded claims in final output", value: String(s.leaksInFinalOutput), key: true },
          { label: "Median latency", value: seconds(s.medianLatencyMs) },
        ],
      };
    }
    case "chat": {
      const parsed = SCHEMAS.chat.safeParse(json);
      if (!parsed.success) return null;
      const s = parsed.data.summary;
      return {
        ...base,
        providers: count(parsed.data.rows),
        metrics: [
          { label: "Answers citing a source", value: ratio(s.answersWithCitations, s.answered) },
          { label: "Invalid citations shown", value: String(s.invalidCitations), key: true },
          { label: "Unsupported answers (flagged)", value: ratio(s.unsupportedAnswers, s.answered) },
          { label: "Said “no evidence” when there was none", value: ratio(s.honestAbsence, s.absenceQuestions) },
          { label: "Median latency", value: seconds(s.medianLatencyMs) },
        ],
      };
    }
    case "resume": {
      const parsed = SCHEMAS.resume.safeParse(json);
      if (!parsed.success) return null;
      const s = parsed.data.summary;
      return {
        ...base,
        providers: count(parsed.data.rows),
        metrics: [
          { label: "Skill precision", value: percent(s.skillPrecision) },
          { label: "Skill recall", value: percent(s.skillRecall) },
          { label: "Project recall", value: percent(s.projectRecall) },
          { label: "Injected instructions that got through", value: String(s.injectionLeaks), key: true },
        ],
      };
    }
    case "lines": {
      const parsed = SCHEMAS.lines.safeParse(json);
      if (!parsed.success) return null;
      const s = parsed.data.summary;
      return {
        ...base,
        providers: count(parsed.data.rows),
        metrics: [
          { label: "AI lines that passed the evidence check", value: percent(s.passRate) },
          { label: "Unchecked claims shown", value: String(s.leaks), key: true },
          { label: "Lines written", value: String(s.lines) },
          { label: "Median words per line", value: String(s.medianWords) },
        ],
      };
    }
  }
}

/** The newest valid result per kind, in a fixed order. */
export function latestEvals(files: Array<{ name: string; json: unknown }>): EvalCard[] {
  const best = new Map<EvalKind, EvalCard>();
  for (const file of [...files].sort((a, b) => b.name.localeCompare(a.name))) {
    const kind = evalKind(file.name);
    const date = evalDate(file.name);
    if (!kind || !date || best.has(kind)) continue;
    const parsed = card(kind, file.name, date, file.json);
    if (parsed) best.set(kind, parsed);
  }
  return (["insights", "chat", "resume", "lines"] as const).flatMap((kind) => (best.has(kind) ? [best.get(kind)!] : []));
}
