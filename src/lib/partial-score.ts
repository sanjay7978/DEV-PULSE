import type { AnalysisResult } from "@/lib/schemas";

/** Words for a report whose GitHub read was incomplete (`src/engine/partial.ts` computes the range). Pure and client-safe. */

type Partial = NonNullable<AnalysisResult["partial"]>;

const MISSING: Record<Partial["missing"][number], string> = {
  repositories: "some repositories",
  details: "the files of some repositories",
  files: "some source and test files",
  authorship: "commit counts for some repositories",
  maintenance: "releases and issues",
  calendar: "the contribution calendar",
};

/** "50–58", or "50 or more" when unread repos leave no upper bound. */
export function scoreRange(partial: Partial): string {
  return partial.openEnded ? `${partial.low} or more` : `${partial.low}–${partial.high}`;
}

/** Short caption for badges and share images: "Partial read, 50–58". */
export function partialCaption(partial: AnalysisResult["partial"]): string | null {
  return partial ? `Partial read, ${scoreRange(partial)}` : null;
}

export function partialNote(partial: Partial): string {
  const parts = partial.missing.map((part) => MISSING[part]);
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0];
  return `GitHub didn't return ${list} this time. A complete read would score ${scoreRange(partial)}.`;
}
