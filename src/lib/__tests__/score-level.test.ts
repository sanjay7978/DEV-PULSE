import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { renderBadge } from "@/lib/badge";
import { levelIndex, levelRange, SCORE_LEVELS, scoreLevel } from "@/lib/score-level";

describe("scoreLevel", () => {
  it("maps every score to exactly one level with the agreed ranges", () => {
    const expected: Array<[number, string]> = [
      [0, "Beginner"], [39, "Beginner"],
      [40, "Developing"], [59, "Developing"],
      [60, "Intermediate"], [74, "Intermediate"],
      [75, "Strong"], [89, "Strong"],
      [90, "Exceptional"], [100, "Exceptional"],
    ];
    for (const [score, label] of expected) expect(scoreLevel(score).label).toBe(label);
  });

  it("covers 0–100 without gaps or overlaps", () => {
    for (let score = 0; score <= 100; score += 1) {
      expect(SCORE_LEVELS.filter((level) => score >= level.min && score <= level.max)).toHaveLength(1);
    }
  });

  it("clamps and rounds odd input", () => {
    expect(scoreLevel(-5).id).toBe("beginner");
    expect(scoreLevel(140).id).toBe("exceptional");
    expect(scoreLevel(74.6).id).toBe("strong");
    expect(scoreLevel(Number.NaN).id).toBe("beginner");
    expect(levelIndex(90)).toBe(4);
  });

  it("describes ranges", () => {
    expect(SCORE_LEVELS.map(levelRange)).toEqual(["Score under 40", "Score 40–59", "Score 60–74", "Score 75–89", "Score 90+"]);
  });

  it("never appears on the badge", () => {
    expect(renderBadge({ username: "octocat", score: 62, components: [], style: "card", theme: "dark" })).not.toMatch(/Beginner|Developing|Intermediate|Strong|Exceptional/);
  });
});

/**
 * Guard: no other file may turn a score into a level or band. It fails when
 * code compares a score with a level boundary, writes a level word as a
 * string, or shows the AI's own `experienceLevel` guess.
 */
describe("one source of truth for levels", () => {
  const root = join(process.cwd(), "src");
  const OWNER = "src/lib/score-level.ts";
  // Scores that are not the Developer Intelligence Score, or the AI's output contract.
  const ALLOWED: Record<string, string> = {
    "src/components/interview/scorecard.tsx": "mock interview score, not the profile score",
    "src/lib/schemas.ts": "the AI output enum, kept so stored reports parse; never shown",
    "src/services/ai/prompt.ts": "the AI output contract",
  };

  function sourceFiles(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) return name === "__tests__" ? [] : sourceFiles(path);
      return /\.(ts|tsx)$/.test(name) ? [path] : [];
    });
  }

  const files = sourceFiles(root)
    .map((path) => ({ path: relative(process.cwd(), path), text: readFileSync(path, "utf8") }))
    .filter((file) => file.path !== OWNER && !(file.path in ALLOWED));

  const boundaries = [...new Set(SCORE_LEVELS.flatMap((level) => [level.min, level.max + 1]))].filter((value) => value > 0 && value <= 100);
  const comparison = new RegExp(`score\\w*(?:\\.\\w+)*\\s*(?:>=|<=|>|<)\\s*(?:${boundaries.join("|")})\\b`, "i");
  const levelWord = new RegExp(`["'\`](?:${SCORE_LEVELS.map((level) => level.label).join("|")})["'\`]`);

  it("finds the source files", () => {
    expect(files.length).toBeGreaterThan(50);
  });

  it("has no other score-to-level comparisons", () => {
    expect(files.filter((file) => comparison.test(file.text)).map((file) => file.path)).toEqual([]);
  });

  it("has no level words written as strings elsewhere", () => {
    expect(files.filter((file) => levelWord.test(file.text)).map((file) => file.path)).toEqual([]);
  });

  it("keeps the level words to calibration, never on a page, image, badge or prompt", () => {
    const users = files.filter((file) => /\bscoreLevel\b|\bSCORE_LEVELS\b/.test(file.text)).map((file) => file.path);
    // The dev card uses the ranges for rarity; its own test checks that no word leaks.
    expect(users.sort()).toEqual(["src/lib/dev-card.ts", "src/lib/score-calibration.ts"]);
  });

  it("never shows the AI's experience level guess", () => {
    const shown = files.filter((file) => /(?:src\/components|src\/app)\//.test(file.path) && /\.experienceLevel\b/.test(file.text));
    expect(shown.map((file) => file.path)).toEqual([]);
  });

  it("catches a component that computes its own level", () => {
    expect(comparison.test("if (report.score >= 75) return 'Senior';")).toBe(true);
    expect(levelWord.test('const label = "Strong";')).toBe(true);
  });
});
