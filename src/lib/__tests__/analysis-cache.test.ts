import { beforeEach, describe, expect, it, vi } from "vitest";
import { PARTIAL_TTL_MS, storeAnalysis } from "@/lib/analysis-cache";
import { partialCaption, partialNote } from "@/lib/partial-score";
import { type AnalysisResult, analysisResultSchema } from "@/lib/schemas";
import demoReport from "@/demo/demo-report";

const table = vi.hoisted(() => ({ findUnique: vi.fn(), upsert: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { analysis: table } }));
vi.mock("@/lib/env", () => ({ getCacheEnv: () => ({ ANALYSIS_CACHE_TTL_HOURS: 24 }) }));

const NOW = new Date("2026-12-31T12:00:00Z");
const PARTIAL = { low: 50, high: 58, openEnded: false, missing: ["files"] as ["files"] };
const complete = { ...demoReport, insightsSource: "gemini" } as AnalysisResult;
const partial = analysisResultSchema.parse({ ...complete, partial: PARTIAL });
const stored = (result: AnalysisResult, expiresAt: Date) => ({ result, expiresAt });
const ttl = () => table.upsert.mock.calls[0][0].create.expiresAt.getTime() - NOW.getTime();

beforeEach(() => vi.resetAllMocks());

describe("storeAnalysis", () => {
  it("keeps a partial read only briefly, even with AI text", async () => {
    table.findUnique.mockResolvedValue(null);
    await storeAnalysis(partial, NOW);
    expect(ttl()).toBe(PARTIAL_TTL_MS);
  });

  it("never replaces a current complete report with a partial one", async () => {
    table.findUnique.mockResolvedValue(stored(complete, new Date(NOW.getTime() + 1_000)));
    await storeAnalysis(partial, NOW);
    expect(table.upsert).not.toHaveBeenCalled();
  });

  it("replaces an expired complete report, and any partial one", async () => {
    table.findUnique.mockResolvedValue(stored(complete, new Date(NOW.getTime() - 1_000)));
    await storeAnalysis(partial, NOW);
    table.findUnique.mockResolvedValue(stored(partial, new Date(NOW.getTime() + 1_000)));
    await storeAnalysis(partial, NOW);
    expect(table.upsert).toHaveBeenCalledTimes(2);
  });

  it("keeps a complete report for the full time", async () => {
    await storeAnalysis(complete, NOW);
    expect(ttl()).toBe(24 * 60 * 60 * 1_000);
  });
});

describe("partial wording", () => {
  it("shows the range, or a floor when repos were never opened", () => {
    expect(partialCaption(PARTIAL)).toBe("Partial read, 50–58");
    expect(partialCaption(undefined)).toBeNull();
    expect(partialNote({ ...PARTIAL, openEnded: true, missing: ["details", "calendar"] })).toBe(
      "GitHub didn't return the files of some repositories and the contribution calendar this time. A complete read would score 50 or more.",
    );
  });
});
