import { topProgrammingLanguages } from "@/lib/languages";
import type { AnalysisResult } from "@/lib/schemas";

/**
 * The three big numbers in the report hero: original repos, top language,
 * and how many weeks of the last year had contributions. Pure, read from the
 * report (activity comes from the engine's own evidence text).
 */

export type HeadlineFact =
  | { id: "original"; label: string; value: number }
  | { id: "language"; label: string; text: string }
  | { id: "activity"; label: string; value: number; of: number };

const WEEKS = /^(\d+) of the last 52 weeks with contributions/;
const MONTHS = /^Pushes in (\d+) of the last 12 months/;

export function activeTime(result: Pick<AnalysisResult, "scoring">): { value: number; of: 52 | 12; unit: "weeks" | "months" } | null {
  const evidence = result.scoring.categories.find((category) => category.id === "activity")?.signals.find((signal) => signal.id === "consistency")?.evidence ?? [];
  for (const item of evidence) {
    const weeks = WEEKS.exec(item.detail);
    if (weeks) return { value: Number(weeks[1]), of: 52, unit: "weeks" };
    // Profiles that hide their calendar are measured by monthly pushes instead.
    const months = MONTHS.exec(item.detail);
    if (months) return { value: Number(months[1]), of: 12, unit: "months" };
  }
  return null;
}

export function headlineFacts(result: Pick<AnalysisResult, "repoStats" | "languageShare" | "technologies" | "scoring">): HeadlineFact[] {
  const facts: HeadlineFact[] = [{ id: "original", label: "Original repos", value: result.repoStats.original }];
  const [language] = topProgrammingLanguages(result, 1);
  if (language) facts.push({ id: "language", label: "Top language", text: language });
  const active = activeTime(result);
  if (active) facts.push({ id: "activity", label: active.unit === "weeks" ? "Active weeks this year" : "Active months this year", value: active.value, of: active.of });
  return facts;
}
