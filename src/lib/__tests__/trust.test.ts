import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { evalDate, evalKind, latestEvals } from "@/lib/eval-summary";
import { duration, GUARDRAILS, retentionRows } from "@/lib/trust";

describe("guardrails", () => {
  it("name files that exist", () => {
    for (const guardrail of GUARDRAILS) for (const source of guardrail.sources) expect(existsSync(source), source).toBe(true);
  });
});

describe("retention", () => {
  it("formats durations from the code's constants", () => {
    expect(duration(60 * 60 * 1_000)).toBe("1 hour");
    expect(duration(24 * 60 * 60 * 1_000)).toBe("1 day");
    expect(duration(7 * 24 * 60 * 60 * 1_000)).toBe("7 days");
    const rows = retentionRows({ analysisAiHours: 24, analysisRulesMs: 3_600_000, proofMs: 86_400_000, xrayMs: 86_400_000, resumeClaimsMs: 604_800_000, resumeLinesMs: 604_800_000, roadmapsPerUser: 10, recruiterLinkDays: 90 });
    expect(rows[0].kept).toBe("1 day (1 hour without AI)");
    expect(rows.find((row) => row.what === "Resume claims")?.kept).toBe("7 days");
  });
});

describe("eval summaries", () => {
  it("parse the committed results, newest per kind", () => {
    const files = readdirSync("eval/results")
      .filter((name) => name.endsWith(".json"))
      .map((name) => ({ name, json: JSON.parse(readFileSync(`eval/results/${name}`, "utf8")) as unknown }));
    const cards = latestEvals(files);
    expect(cards.map((card) => card.kind)).toEqual(["insights", "chat", "resume", "lines"]);
    expect(cards.find((card) => card.kind === "resume")?.file).toBe("resume-2026-10-24T19-12-22-355Z.json");
    expect(cards.find((card) => card.kind === "chat")?.providers).toEqual({ openrouter: 22, rules: 2 });
  });

  it("skip malformed files and fall back to an older valid one", () => {
    const good = { summary: { cases: 4, lines: 20, passRate: 1, leaks: 0, medianWords: 12 }, rows: [{ source: "gemini" }] };
    const cards = latestEvals([
      { name: "lines-2026-11-01T00-00-00-000Z.json", json: { nope: true } },
      { name: "lines-2026-10-01T00-00-00-000Z.json", json: good },
      { name: "notes.md", json: null },
    ]);
    expect(cards).toHaveLength(1);
    expect(cards[0].date).toBe("2026-10-01T00:00:00.000Z");
  });

  it("recognise file names", () => {
    expect(evalKind("2026-10-15T11-49-02-606Z.json")).toBe("insights");
    expect(evalKind("chat-2026-10-18T18-23-14-694Z.md")).toBeNull();
    expect(evalDate("chat-2026-10-18T19-07-34-456Z.json")).toBe("2026-10-18T19:07:34.456Z");
  });
});
