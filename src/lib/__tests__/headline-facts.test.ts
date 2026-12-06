import { describe, expect, it } from "vitest";
import demo from "@/lib/__tests__/fixtures/sample-report.json";
import { activeTime, headlineFacts } from "@/lib/headline-facts";
import { analysisResultSchema } from "@/lib/schemas";

const REPORT = analysisResultSchema.parse(demo);

function withConsistency(detail: string) {
  return {
    ...REPORT,
    scoring: {
      ...REPORT.scoring,
      categories: REPORT.scoring.categories.map((category) =>
        category.id === "activity"
          ? { ...category, signals: category.signals.map((signal) => (signal.id === "consistency" ? { ...signal, evidence: [{ repo: "(profile)", detail }] } : signal)) }
          : category,
      ),
    },
  };
}

describe("headlineFacts", () => {
  it("reads original repos, the top programming language, and active weeks", () => {
    expect(headlineFacts(REPORT)).toEqual([
      { id: "original", label: "Original repos", value: 19 },
      { id: "language", label: "Top language", text: "TypeScript" },
      { id: "activity", label: "Active weeks this year", value: 15, of: 52 },
    ]);
  });

  it("falls back to active months when the calendar is hidden", () => {
    expect(activeTime(withConsistency("Pushes in 7 of the last 12 months (contribution calendar unavailable)"))).toEqual({ value: 7, of: 12, unit: "months" });
  });

  it("skips what it can't read instead of guessing", () => {
    const facts = headlineFacts({ ...withConsistency("something else"), languageShare: { HTML: 100 } });
    expect(facts.map((fact) => fact.id)).toEqual(["original"]);
  });
});
