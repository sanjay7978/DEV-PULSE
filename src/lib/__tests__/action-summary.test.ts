import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { analyzeProfile } from "@/engine";
import { fixPlan } from "@/engine/fix-plan";
import * as fixtures from "@/engine/__tests__/fixtures";
import { actionSnapshot, belowMinimum, changeSince, escapeMarkdown, parseInputs, renderSummary, type SummaryInput } from "@/lib/action-summary";
import { scoreSnapshotSchema } from "@/lib/schemas";

const { NOW } = fixtures;
const strongProfile = fixtures.strongProfile();
const thinProfile = fixtures.thinProfile();

function input(profile = strongProfile, extra: Partial<SummaryInput> = {}): SummaryInput {
  const engine = analyzeProfile(profile, NOW);
  return {
    username: profile.login,
    repository: `${profile.login}/${engine.projects[0].name}`,
    engine,
    plan: fixPlan(profile, NOW, engine),
    partial: null,
    previous: null,
    latest: actionSnapshot(engine, NOW),
    ...extra,
  };
}
const PARTIAL = { low: 50, high: 58, openEnded: false, missing: ["files" as const] };

describe("parseInputs", () => {
  it("reads the username and an optional minimum", () => {
    expect(parseInputs({ DEVPULSE_USERNAME: "octocat", DEVPULSE_MIN_SCORE: "" })).toEqual({ username: "octocat", minScore: null });
    expect(parseInputs({ DEVPULSE_USERNAME: "octocat", DEVPULSE_MIN_SCORE: " 60 " }).minScore).toBe(60);
    expect(parseInputs({ DEVPULSE_USERNAME: "octocat", DEVPULSE_MIN_SCORE: "0" }).minScore).toBe(0);
  });

  it("rejects what it can't use instead of ignoring it", () => {
    expect(() => parseInputs({})).toThrow(/username/);
    expect(() => parseInputs({ DEVPULSE_USERNAME: "a/b" })).toThrow(/username/);
    for (const bad of ["101", "-1", "6.5", "high"]) expect(() => parseInputs({ DEVPULSE_USERNAME: "octocat", DEVPULSE_MIN_SCORE: bad })).toThrow(/min-score/);
  });
});

describe("belowMinimum", () => {
  it("fails only when the score is certainly below", () => {
    expect(belowMinimum(59, null, 60)).toBe(true);
    expect(belowMinimum(60, null, 60)).toBe(false);
    expect(belowMinimum(10, null, null)).toBe(false);
    expect(belowMinimum(50, PARTIAL, 55)).toBe(false);
    expect(belowMinimum(50, PARTIAL, 59)).toBe(true);
    expect(belowMinimum(50, { ...PARTIAL, openEnded: true }, 90)).toBe(false);
  });
});

describe("the snapshot", () => {
  it("survives being written and read back", () => {
    const { latest } = input();
    expect(scoreSnapshotSchema.parse(JSON.parse(JSON.stringify(latest)))).toEqual(latest);
  });
});

describe("renderSummary", () => {
  it("shows the score, every category and this repository on the first run", () => {
    const first = input();
    const text = renderSummary(first);
    expect(text).toContain(`## DevPulse: ${first.engine.score} / 100 for @`);
    for (const category of first.engine.categories) expect(text).toContain(`| ${category.score} / ${category.max} |`);
    expect(text).toContain("First run.");
    expect(text).not.toContain("Change |");
    expect(text).toContain("### This repository");
    expect(text).toContain("- Tests: counted");
  });

  it("says what changed since the last run", () => {
    const before = actionSnapshot(analyzeProfile(thinProfile, NOW), NOW);
    const next = input(strongProfile, { previous: before });
    const text = renderSummary(next);
    expect(changeSince(before, next.latest)).toBe(next.engine.score - before.score);
    expect(text).toContain(`**+${next.engine.score - before.score} because`);
    expect(text).toContain("Change |");
  });

  it("never compares partial reads or different scoring rules", () => {
    const { latest } = input();
    const partial = renderSummary(input(strongProfile, { previous: latest, partial: PARTIAL }));
    expect(partial).toContain("A complete read would score 50–58");
    expect(partial).not.toContain("Change |");
    const old = { ...latest, scoringVersion: "old" };
    expect(changeSince(old, latest)).toBeNull();
    expect(renderSummary(input(strongProfile, { previous: old }))).toContain("scoring rules changed");
  });

  it("offers at most three fixes with their measured gain", () => {
    const next = input(thinProfile);
    const text = renderSummary(next);
    const shown = text.split("\n").filter((line) => line.startsWith("1. ["));
    expect(shown).toHaveLength(Math.min(3, next.plan.steps.length));
    expect(shown.length).toBeGreaterThan(0);
    expect(shown[0]).toContain(`**+${next.plan.steps[0].gain}**`);
  });

  it("leaves the repository section out when the repository belongs to someone else", () => {
    expect(renderSummary(input(strongProfile, { repository: "some-org/app" }))).not.toContain("### This repository");
    expect(renderSummary(input(strongProfile, { repository: `${strongProfile.login}/secret` }))).toContain("Not read.");
  });

  it("keeps names from GitHub from becoming markup", () => {
    expect(escapeMarkdown("a|b\n<img src=x> [x](y) `c`")).toBe("a\\|b &lt;img src=x> \\[x\\]\\(y\\) \\`c\\`");
  });
});

describe("action.yml", () => {
  const manifest = readFileSync("action.yml", "utf8");
  it("passes inputs through the environment, never into the script", () => {
    for (const line of manifest.split("\n").filter((entry) => /^\s+run:/.test(entry))) expect(line).not.toContain("${{");
  });
});
