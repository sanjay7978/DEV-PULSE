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

  it("ranks nobody without a job: input order, with pending and failed rows last", () => {
    const rows = rankShortlist(
      [done(weak), { username: "missing", status: "error", message: "User not found" }, done(strong), { username: "slow", status: "running", stage: "scoring" }, done(medium)],
      { role: "general", requirements: null },
    );
    expect(rows.map((row) => [row.rank, row.username])).toEqual([
      [null, "weak"],
      [null, "strong"],
      [null, "medium"],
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

  it("never lets the profile score decide: equal evidence shares a rank, in input order", () => {
    const requirements = extractRequirementsByRules(JD);
    const lower = variant("lower", 0.5);
    const higher = variant("higher", 1.0);
    const missing = variant("missing", 1.0, ["PostgreSQL", "React"]);
    for (const role of ["general", "frontend"] as const) {
      const rows = rankShortlist([done(missing), done(lower), done(higher)], { role, requirements });
      expect(rows.map((row) => [row.rank, row.username])).toEqual([
        [1, "lower"],
        [1, "higher"],
        [3, "missing"],
      ]);
    }
  });

  it("gives no rank when nothing in the job can be checked against code", () => {
    const rows = rankShortlist([done(weak), done(strong)], { role: "general", requirements: [{ name: "5 years of experience", kind: "other", importance: "required" }] });
    expect(rows.map((row) => [row.rank, row.username])).toEqual([
      [null, "weak"],
      [null, "strong"],
    ]);
  });

  it("still shows the role-weighted score", () => {
    const [row] = rankShortlist([done(strong)], { role: "frontend", requirements: null });
    expect(row.score).toBe(strong.score);
    expect(row.roleScore).toBeGreaterThan(0);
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
    expect(csv.startsWith("﻿Rank,Username,Name,Job fit,Required skills demonstrated,Required gaps,Profile score (not used to rank),Backend score (not used to rank),Top technologies,Report,Status\r\n")).toBe(true);
    const lines = csv.trim().split("\r\n");
    expect(lines).toHaveLength(4);
    expect(lines[1]).toMatch(/^1,strong,STRONG,\d+,\d+\/\d+,/);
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
