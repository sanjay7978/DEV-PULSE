import { describe, expect, it } from "vitest";
import demoReport from "@/lib/__tests__/fixtures/sample-report.json";
import { analysisResultSchema, type AnalysisResult } from "@/lib/schemas";
import { DRAW_DAMAGE, damageFor, MAX_DAMAGE, MIN_DAMAGE, ROUND_IDS, START_HP, versus, versusPath } from "@/lib/versus";

const demo = analysisResultSchema.parse(demoReport);

/** A weaker rival: same shape, every category roughly halved, a different name. */
function rival(overrides: (report: AnalysisResult) => void = () => {}): AnalysisResult {
  const report = structuredClone(demo);
  report.profile = { ...report.profile, username: "rival-dev", name: "Rival Dev" };
  report.score = 41;
  report.scoring.categories = report.scoring.categories.map((category) => ({ ...category, score: Math.floor(category.score / 2) }));
  overrides(report);
  return report;
}

describe("versus", () => {
  it("plays six rounds and is deterministic", () => {
    const first = versus(demo, rival());
    expect(first.rounds.map((round) => round.id)).toEqual([...ROUND_IDS]);
    expect(versus(demo, rival())).toEqual(first);
  });

  it("mirrors exactly when the fighters swap sides", () => {
    const ab = versus(demo, rival());
    const ba = versus(rival(), demo);
    expect(ba.winner).toBe(ab.winner === null ? null : 1 - ab.winner);
    expect(ba.tally).toEqual([ab.tally[1], ab.tally[0], ab.tally[2]]);
    ab.rounds.forEach((round, index) => {
      const mirror = ba.rounds[index];
      expect(mirror.winner).toBe(round.winner === null ? null : 1 - round.winner);
      expect(mirror.damage).toEqual([round.damage[1], round.damage[0]]);
      expect(mirror.hp).toEqual([round.hp[1], round.hp[0]]);
      expect(mirror.sides).toEqual([round.sides[1], round.sides[0]]);
    });
  });

  it("draws every round against itself", () => {
    const self = versus(demo, demo);
    expect(self.rounds.every((round) => round.winner === null && round.decidedBy === "draw")).toBe(true);
    expect(self.winner).toBeNull();
    expect(self.tip).toBeNull();
    expect(self.summary).toContain("dead heat");
    expect(self.rounds.at(-1)!.hp).toEqual([START_HP - DRAW_DAMAGE * 6, START_HP - DRAW_DAMAGE * 6]);
  });

  it("keeps damage in bounds and HP at or above zero", () => {
    expect(damageFor(0)).toBe(MIN_DAMAGE);
    expect(damageFor(1)).toBe(MAX_DAMAGE);
    const empty = rival((report) => {
      report.scoring.categories = report.scoring.categories.map((category) => ({ ...category, score: 0 }));
      report.projects = [];
      report.technologies = [];
      report.activity = null;
    });
    const result = versus(demo, empty);
    let previous = [START_HP, START_HP];
    for (const round of result.rounds) {
      for (const side of [0, 1] as const) {
        expect(round.damage[side]).toBeLessThanOrEqual(MAX_DAMAGE);
        expect(round.hp[side]).toBeGreaterThanOrEqual(0);
        expect(round.hp[side]).toBe(Math.max(0, previous[side] - round.damage[side]));
      }
      previous = round.hp;
    }
  });

  it("crowns the fighter who won more rounds, and names them in the summary", () => {
    const result = versus(demo, rival());
    expect(result.tally[0]).toBeGreaterThan(result.tally[1]);
    expect(result.winner).toBe(0);
    expect(result.decidedBy).toBe("rounds");
    expect(result.summary).toContain(`@${demo.profile.username}`);
    expect(result.summary).toContain(`${result.tally[0]}–${result.tally[1]}`);
    expect(result.tip?.side).toBe(1);
  });

  it("falls back to the overall score when rounds are level", () => {
    const twin = structuredClone(demo);
    twin.profile = { ...twin.profile, username: "twin" };
    twin.score = demo.score - 5;
    const result = versus(demo, twin);
    expect(result.tally[0]).toBe(result.tally[1]);
    expect(result.winner).toBe(0);
    expect(result.decidedBy).toBe("score");
  });

  it("ignores README-only technologies in Stack range", () => {
    const base = versus(demo, demo).rounds.find((round) => round.id === "range")!;
    const padded = structuredClone(demo);
    padded.technologies = [
      ...padded.technologies,
      ...["Kubernetes", "Rust", "Svelte", "Kafka"].map((name) => ({ name, category: "devops" as const, strength: "weak" as const, repos: ["fake"], evidence: [] })),
    ];
    const round = versus(padded, demo).rounds.find((item) => item.id === "range")!;
    expect(round.sides[0]).toEqual(base.sides[0]);
    expect(round.winner).toBeNull();
  });

  it("doesn't count forks or mostly-someone-else's repos in Practices", () => {
    const padded = structuredClone(demo);
    const template = padded.projects[0];
    padded.projects = [
      ...padded.projects,
      { ...template, name: "forked-thing", classification: "fork", authoredShare: 1, practices: { ...template.practices, tests: true, ci: true } },
      { ...template, name: "team-thing", classification: "original", authoredShare: 0.2, practices: { ...template.practices, tests: true, ci: true } },
    ];
    const round = versus(padded, demo).rounds.find((item) => item.id === "practices")!;
    expect(round.winner).toBeNull();
    expect(round.sides[0].evidence).not.toMatch(/forked-thing|team-thing/);
  });

  it("builds a lower-case battle path", () => {
    expect(versusPath("Octo", "Cat")).toBe("/versus/octo/cat");
  });
});
