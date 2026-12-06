import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import demoReport from "@/lib/__tests__/fixtures/sample-report.json";
import { extractRequirementsByRules } from "@/lib/job-match";
import { analyzeRequestSchema, analysisResultSchema, type AnalysisResult } from "@/lib/schemas";
import { type CandidateState, csvCell, parseUsernames, rankShortlist, SHORTLIST_MAX, toCsv } from "@/lib/shortlist";

const demo = analysisResultSchema.parse(demoReport);
const JD = readFileSync(fileURLToPath(new URL("./fixtures/ai-engineer-jd.txt", import.meta.url)), "utf8");

/** A variant of the demo report with every category scaled, and optionally without some technologies. */
function variant(username: string, factor: number, dropTech: string[] = []): AnalysisResult {
  const categories = demo.scoring.categories.map((category) => ({ ...category, score: Math.round(category.score * factor) }));
  return {
    ...demo,
    score: categories.reduce((sum, category) => sum + category.score, 0),
    scoring: { ...demo.scoring, categories },
    technologies: demo.technologies.filter((technology) => !dropTech.includes(technology.name)),
    profile: { ...demo.profile, username, name: username.toUpperCase() },
  };
}
const done = (report: AnalysisResult): CandidateState => ({ username: report.profile.username, status: "done", report });

describe("parseUsernames", () => {
  it("accepts mixed separators, @names, and GitHub URLs, and dedupes", () => {
    const parsed = parseUsernames("octocat, @torvalds\nhttps://github.com/gaearon/ github.com/Octocat  rasbt;karpathy");
    expect(parsed).toEqual({ usernames: ["octocat", "torvalds", "gaearon", "rasbt", "karpathy"], invalid: [], overLimit: [] });
  });

  it("reports invalid names and caps the list", () => {
    const names = Array.from({ length: SHORTLIST_MAX + 2 }, (_, index) => `user${index}`);
    const parsed = parseUsernames(`${names.join(" ")} -bad- not_valid!`);
    expect(parsed.usernames).toHaveLength(SHORTLIST_MAX);
    expect(parsed.overLimit).toEqual(["user10", "user11"]);
    expect(parsed.invalid).toEqual(["-bad-", "not_valid!"]);
  });
});

describe("rankShortlist", () => {
  const strong = variant("strong", 1.0);
  const medium = variant("medium", 0.8);
  const weak = variant("weak", 0.5);

  it("ranks by score without a job, and puts pending and failed rows last", () => {
    const rows = rankShortlist(
      [done(weak), { username: "missing", status: "error", message: "User not found" }, done(strong), { username: "slow", status: "running", stage: "scoring" }, done(medium)],
      { role: "general", requirements: null },
    );
    expect(rows.map((row) => [row.rank, row.username])).toEqual([
      [1, "strong"],
      [2, "medium"],
      [3, "weak"],
      [null, "slow"],
      [null, "missing"],
    ]);
  });

  it("ranks by job fit when a job description is given", () => {
    // Without PostgreSQL and React evidence, a higher-scoring profile fits this job worse.
    const highScoreWrongStack = variant("high-score", 1.0, ["PostgreSQL", "React", "Next.js", "Express.js"]);
    const rightStack = variant("right-stack", 0.8);
    const rows = rankShortlist([done(highScoreWrongStack), done(rightStack)], { role: "general", requirements: extractRequirementsByRules(JD) });
    expect(rows.map((row) => row.username)).toEqual(["right-stack", "high-score"]);
    expect(rows[0].fit!.fitScore!).toBeGreaterThan(rows[1].fit!.fitScore!);
    expect(rows[1].fit!.gaps).toEqual(expect.arrayContaining(["PostgreSQL", "React"]));
  });

  it("re-ranks by role-weighted score", () => {
    const noFrontend = { ...variant("backend-heavy", 0.9), skillCoverage: demo.skillCoverage.map((area) => (area.category === "frontend" || area.category === "testing" ? { ...area, value: 0 } : area)) };
    const allRound = variant("all-round", 0.85);
    expect(rankShortlist([done(noFrontend), done(allRound)], { role: "general", requirements: null })[0].username).toBe("backend-heavy");
    expect(rankShortlist([done(noFrontend), done(allRound)], { role: "frontend", requirements: null })[0].username).toBe("all-round");
  });
});

describe("CSV", () => {
  it("quotes commas, quotes, and newlines", () => {
    expect(csvCell('Ada "The Countess", L')).toBe('"Ada ""The Countess"", L"');
    expect(csvCell("two\nlines")).toBe('"two\nlines"');
    expect(csvCell(42)).toBe("42");
  });

  it("neutralizes spreadsheet formulas in user-written text", () => {
    expect(csvCell('=HYPERLINK("https://evil.example","click")')).toBe('"\'=HYPERLINK(""https://evil.example"",""click"")"');
    expect(csvCell("+1-555")).toBe("'+1-555");
    expect(csvCell("@sum")).toBe("'@sum");
    expect(csvCell(-3)).toBe("-3");
  });

  it("exports ranked rows with a BOM, header, and report links", () => {
    const evil = { ...variant("evil", 0.6), profile: { ...variant("evil", 0.6).profile, name: "=cmd|' /C calc'!A0" } };
    const rows = rankShortlist([done(variant("strong", 1)), done(evil), { username: "ghost", status: "error", message: "User not found" }], { role: "backend", requirements: extractRequirementsByRules(JD) });
    const csv = toCsv(rows, { role: "backend", hasJob: true, siteUrl: "https://dev-pulse-alpha-nine.vercel.app/" });
    expect(csv.startsWith("﻿Rank,Username,Name,Score,Backend score,Job fit,Required skills demonstrated,Required gaps,Top technologies,Report,Status\r\n")).toBe(true);
    const lines = csv.trim().split("\r\n");
    expect(lines).toHaveLength(4);
    expect(lines[1]).toMatch(/^1,strong,STRONG,\d+,[\d.]+,\d+,\d+\/\d+,/);
    expect(lines[1]).toContain("https://dev-pulse-alpha-nine.vercel.app/report/strong,analyzed");
    expect(lines[2]).toContain("'=cmd|' /C calc'!A0");
    expect(lines[3]).toBe(",ghost,,,,,,,,,error: User not found");
  });
});

describe("analyze request", () => {
  it("defaults to AI insights and accepts rules-only", () => {
    expect(analyzeRequestSchema.parse({ username: "octocat" }).insights).toBe("ai");
    expect(analyzeRequestSchema.parse({ username: "octocat", insights: "rules" }).insights).toBe("rules");
    expect(analyzeRequestSchema.safeParse({ username: "octocat", insights: "none" }).success).toBe(false);
  });
});
