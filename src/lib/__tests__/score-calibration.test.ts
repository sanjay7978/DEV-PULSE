import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  calibrate,
  combineLabels,
  parseLabels,
  ranks,
  readmeBlock,
  README_END,
  README_START,
  renderMarkdown,
  replaceReadmeBlock,
  spearman,
  splitCsvLine,
} from "@/lib/score-calibration";

const csv = (rows: string[]) => ["username,human_level,labeler,notes", "# a comment", ...rows].join("\n");
const scored = (username: string, score: number) => ({ username, score, categories: [{ label: "Activity", score: 9, max: 15 }] });

describe("labels file", () => {
  it("ships with only a header and a comment: no invented labels", () => {
    const text = readFileSync("eval/score-labels/labels.csv", "utf8");
    const lines = text.trim().split(/\r?\n/);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toBe("username,human_level,labeler,notes");
    expect(lines[1].startsWith("#")).toBe(true);
    expect(parseLabels(text)).toEqual({ rows: [], errors: [] });
  });

  it("parses quoted notes and skips comments", () => {
    expect(splitCsvLine('octocat,Strong,ana,"ships often, tests ""everything"""')).toEqual(["octocat", "Strong", "ana", 'ships often, tests "everything"']);
    const { rows, errors } = parseLabels(csv(["octocat,strong,ana,", "", "# later", "torvalds,Exceptional,ben,kernel"]));
    expect(errors).toEqual([]);
    expect(rows.map((row) => [row.username, row.level.label])).toEqual([["octocat", "Strong"], ["torvalds", "Exceptional"]]);
  });

  it("reports bad rows with their line instead of guessing", () => {
    const { rows, errors } = parseLabels(csv(["octocat,Senior,ana,", "not a user!,Strong,ana,"]));
    expect(rows).toEqual([]);
    expect(errors).toEqual([
      'line 3: human_level must be one of Beginner, Developing, Intermediate, Strong, Exceptional, not "Senior"',
      'line 4: "not a user!" is not a GitHub username',
    ]);
    expect(parseLabels("user,level\nx,Strong").errors[0]).toMatch(/header must be/);
  });

  it("rejects missing and duplicate reviewer IDs", () => {
    const { rows, errors } = parseLabels(csv(["octocat,Strong,a,", "Octocat,Intermediate,A,", "otter,Beginner,,"]));
    expect(rows).toHaveLength(1);
    expect(errors).toEqual(['line 4: reviewer "A" already labeled "Octocat"', "line 5: a reviewer identifier is required"]);
  });

  it("combines several labelers by median, case-insensitively, and records their spread", () => {
    const { rows } = parseLabels(csv(["Octocat,Beginner,a,", "octocat,Strong,b,", "octocat,Intermediate,c,"]));
    expect(combineLabels(rows)).toEqual([{ username: "Octocat", level: expect.objectContaining({ label: "Intermediate" }), labels: 3, spread: 3 }]);
  });
});

describe("spearman", () => {
  it("is 1 for the same order, -1 for the reverse, null when undefined", () => {
    expect(spearman([1, 2, 3, 4], [10, 20, 30, 40])).toBeCloseTo(1);
    expect(spearman([1, 2, 3, 4], [40, 30, 20, 10])).toBeCloseTo(-1);
    expect(spearman([1, 2], [1, 2])).toBeNull();
    expect(spearman([1, 1, 1], [1, 2, 3])).toBeNull();
  });

  it("averages tied ranks", () => {
    expect(ranks([10, 20, 20, 30])).toEqual([1, 2.5, 2.5, 4]);
    // Known value: levels with ties against scores.
    expect(spearman([0, 1, 1, 2, 4], [20, 45, 50, 70, 95])).toBeCloseTo(0.9747, 3);
  });
});

describe("calibrate", () => {
  const labels = combineLabels(parseLabels(csv(["ana,Beginner,x,", "ben,Developing,x,", "cy,Strong,x,", "dee,Exceptional,x,", "eve,Intermediate,x,"])).rows);
  const report = calibrate(labels, [scored("ana", 20), scored("ben", 45), scored("cy", 80), scored("dee", 70), scored("eve", 30)]);

  it("counts band matches, near misses and bias", () => {
    expect(report.profiles).toBe(5);
    expect(report.bandAccuracy).toBeCloseTo(3 / 5);
    expect(report.withinOneLevel).toBeCloseTo(3 / 5);
    expect(report.bias).toBeCloseTo((0 + 0 + 0 - 2 - 2) / 5);
    expect(report.confusion[4][2]).toBe(1); // human Exceptional, engine Intermediate
    expect(report.confusion.flat().reduce((sum, value) => sum + value, 0)).toBe(5);
  });

  it("measures observed agreement over independently reviewed scored profiles", () => {
    const names = ["ana", "ben", "cy", "dee"];
    const rows = parseLabels(csv([
      "ana,Beginner,x,", "ana,Beginner,y,",
      "ben,Developing,x,", "ben,Intermediate,y,",
      "cy,Strong,x,", "cy,Beginner,y,",
      "dee,Exceptional,x,",
    ])).rows;
    const report = calibrate(combineLabels(rows), names.map((name) => scored(name, 45)));
    expect(report.doubleReviewedProfiles).toBe(3);
    expect(report.reviewersExactAgreement).toBeCloseTo(1 / 3);
    expect(report.reviewersWithinOneLevel).toBeCloseTo(2 / 3);
  });

  it("lists the biggest disagreements first, with the category breakdown", () => {
    expect(report.disagreements.map((item) => [item.username, item.distance, item.levels])).toEqual([
      ["eve", 30, -2],
      ["dee", 20, -2],
    ]);
    expect(report.disagreements[0].categories).toEqual([{ label: "Activity", score: 9, max: 15 }]);
  });

  it("ignores labels for profiles that couldn't be scored", () => {
    expect(calibrate(labels, [scored("ana", 20)]).profiles).toBe(1);
  });

  it("renders a report and a README block", () => {
    const markdown = renderMarkdown(report, { date: "2026-12-08", scoringVersion: "2026.12.4", skipped: ["ghost: GitHub user not found"] });
    expect(markdown).toContain("| Band match (same level) | 60% |");
    expect(markdown).toContain("- **eve**: human Intermediate, engine Beginner (30, 30 points outside, engine stricter). Activity 9/15");
    expect(markdown).toContain("- ghost: GitHub user not found");
    const readme = `intro\n${readmeBlock(null)}\noutro`;
    expect(readme).toContain("_No calibration run yet._");
    const updated = replaceReadmeBlock(readme, readmeBlock(report, { date: "2026-12-08", scoringVersion: "2026.12.4", file: "eval/results/score-x.md" }));
    expect(updated.startsWith("intro\n")).toBe(true);
    expect(updated.endsWith("\noutro")).toBe(true);
    expect(updated).toContain("| 0.80 | 60% | 60% | -0.80 |");
    expect(updated.split(README_START)).toHaveLength(2);
    expect(updated.split(README_END)).toHaveLength(2);
  });
});
