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
    const rows = retentionRows({ analysisAiHours: 24, analysisRulesMs: 3_600_000, analysisPartialMs: 600_000, proofMs: 86_400_000, xrayMs: 86_400_000, vivaMs: 86_400_000, milestonesMs: 2_592_000_000, resumeClaimsMs: 604_800_000, resumeLinesMs: 604_800_000, roadmapsPerUser: 10, recruiterLinkDays: 90 });
    expect(rows.find((row) => row.what === "Analysis reports")?.kept).toBe("1 day (1 hour without AI, 10 minutes if GitHub's answer was incomplete)");
    expect(rows.find((row) => row.what === "Resume claims")?.kept).toBe("7 days");
  });
});

describe("the retention table", () => {
  /** Every table in the database, and the row on /trust that tells people about it. */
  const TOLD_IN: Record<string, string> = {
    User: "Your account",
    Session: "Sessions",
    RateLimitBucket: "IP quota buckets",
    Analysis: "Analysis reports",
    AnalysisHistory: "Analysis history",
    InterviewQuestionSet: "Interview questions from older reports",
    JobRequirementSet: "Job requirements",
    ScoreSnapshot: "Score history",
    ProfileChunk: "README passages",
    ResumeClaimSet: "Resume claims",
    ResumeLineSet: "Suggested resume lines",
    ProofSet: "Code proofs, X-rays and viva questions",
    VivaSet: "Code proofs, X-rays and viva questions",
    XraySet: "Code proofs, X-rays and viva questions",
    MilestoneSet: "Milestone dates",
    SkillRoadmap: "Roadmaps",
    RecruiterLink: "Recruiter links",
    ProfileOptOut: "Removed profiles",
  };

  it("covers every table", () => {
    const models = [...readFileSync("prisma/schema.prisma", "utf8").matchAll(/^model (\w+)/gm)].map((match) => match[1]);
    expect(Object.keys(TOLD_IN).sort()).toEqual(models.sort());
    const told = retentionRows({ analysisAiHours: 24, analysisRulesMs: 1, analysisPartialMs: 1, proofMs: 1, xrayMs: 1, vivaMs: 1, milestonesMs: 1, resumeClaimsMs: 1, resumeLinesMs: 1, roadmapsPerUser: 10, recruiterLinkDays: 90 }).map((row) => row.what);
    expect([...new Set(Object.values(TOLD_IN))].sort()).toEqual(told.sort());
  });

  it("is matched by removal: every table with a username is cleared", () => {
    const schema = readFileSync("prisma/schema.prisma", "utf8");
    const removal = readFileSync("src/lib/opt-out.ts", "utf8");
    const tables = [...schema.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)].filter((match) => /^\s+username\s/m.test(match[2])).map((match) => match[1]);
    expect(tables.length).toBeGreaterThan(9);
    for (const table of tables.filter((name) => name !== "ProfileOptOut")) {
      expect(removal, table).toContain(`prisma.${table[0].toLowerCase()}${table.slice(1)}.deleteMany`);
    }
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
    expect(cards.find((card) => card.kind === "chat")?.providers).toEqual({ gemini: 24 });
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
