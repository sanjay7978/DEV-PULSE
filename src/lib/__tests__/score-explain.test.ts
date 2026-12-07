import { describe, expect, it } from "vitest";
import demoReport from "@/lib/__tests__/fixtures/sample-report.json";
import { NOW, profile, repo, weeklyContributions } from "@/engine/__tests__/fixtures";
import { applyFix } from "@/engine/fix-plan";
import { analyzeProfile } from "@/engine";
import type { ProfileInput } from "@/engine";
import { changeHeadline, evidenceKey, explainChange, joinNames } from "@/lib/score-explain";
import { snapshotFromResult } from "@/lib/score-history";
import { analysisResultSchema, type ScoreSnapshot } from "@/lib/schemas";

const demo = analysisResultSchema.parse(demoReport);

/** A snapshot of a real engine run, carried on the demo report's shape. */
function snapshotOf(input: ProfileInput, analyzedAt: string): ScoreSnapshot {
  const engine = analyzeProfile(input, NOW);
  return snapshotFromResult({
    ...demo,
    score: engine.score,
    scoring: { version: engine.version, categories: engine.categories },
    meta: { ...demo.meta, analyzedAt, scoringVersion: engine.version },
  });
}

function bare(name: string, overrides = {}) {
  return repo({
    name,
    languages: { JavaScript: 60_000 },
    primaryLanguage: "JavaScript",
    rootEntries: [{ name: "src", type: "tree" }],
    files: { packageJson: JSON.stringify({ name, dependencies: { express: "^4.0.0" } }) },
    ...overrides,
  });
}

function patched(input: ProfileInput, name: string, kind: Parameters<typeof applyFix>[0]): ProfileInput {
  return { ...input, repos: input.repos.map((item) => (item.name === name ? applyFix(kind, item)!.repo : item)) };
}

const base = profile([bare("DriveEase"), bare("Fin-Track")], { contributions: weeklyContributions(20) });
const before = snapshotOf(base, "2026-09-01T00:00:00.000Z");

describe("explainChange", () => {
  it("ties a gain to the repo that caused it", () => {
    const after = snapshotOf(patched(base, "DriveEase", "tests"), "2026-10-01T00:00:00.000Z");
    const change = explainChange(before, after)!;
    expect(change.scoreDelta).toBeGreaterThan(0);
    const tests = change.reasons.find((reason) => reason.signalId === "tests")!;
    expect(tests.sentence).toBe("Added tests to DriveEase");
    expect(tests.delta).toBe(after.signals!.tests.p - before.signals!.tests.p);
    expect(changeHeadline(change)).toMatch(/^\+\d+ because you added tests to DriveEase/);
  });

  it("joins the top two reasons in the headline", () => {
    const after = snapshotOf(patched(patched(base, "DriveEase", "tests"), "Fin-Track", "ci"), "2026-10-01T00:00:00.000Z");
    const headline = changeHeadline(explainChange(before, after)!);
    expect(headline).toContain(" and ");
    // The two biggest gains lead: with unread trees and run status at half credit, the new engineering areas outweigh the practices.
    expect(headline).toMatch(/added tests to DriveEase|set up CI in Fin-Track|the profile now covers/);
  });

  it("says plainly what was lost", () => {
    const withCi = snapshotOf(patched(base, "Fin-Track", "ci"), "2026-09-01T00:00:00.000Z");
    const change = explainChange(withCi, { ...before, analyzedAt: "2026-10-01T00:00:00.000Z" })!;
    expect(change.scoreDelta).toBeLessThan(0);
    expect(change.reasons.find((reason) => reason.signalId === "ci")?.sentence).toBe("Fin-Track no longer counts for continuous integration");
    expect(changeHeadline(change)).toMatch(/^−\d+ because /);
  });

  it("names technologies and areas that became code-backed", () => {
    const after = snapshotOf(patched(base, "DriveEase", "docker"), "2026-10-01T00:00:00.000Z");
    const sentences = explainChange(before, after)!.reasons.map((reason) => reason.sentence);
    expect(sentences).toContain("Docker is now backed by code");
    expect(sentences).toContain("The profile now covers DevOps");
  });

  it("explains activity with the numbers", () => {
    const busier = snapshotOf({ ...base, contributions: weeklyContributions(24) }, "2026-10-01T00:00:00.000Z");
    const reason = explainChange(before, busier)!.reasons.find((item) => item.signalId === "consistency");
    expect(reason?.sentence).toBe("Active weeks went from 20 to 24");
  });

  it("compares only snapshots of one scoring version that both have signals", () => {
    const after = snapshotOf(patched(base, "DriveEase", "tests"), "2026-10-01T00:00:00.000Z");
    expect(explainChange({ ...before, scoringVersion: "2020.1.1" }, after)).toBeNull();
    expect(explainChange({ ...before, signals: null }, after)).toBeNull();
    expect(explainChange({ ...before, signals: undefined }, after)).toBeNull();
  });

  it("reports no change honestly", () => {
    const change = explainChange(before, { ...before, analyzedAt: "2026-10-01T00:00:00.000Z" })!;
    expect(change.reasons).toEqual([]);
    expect(changeHeadline(change)).toBe("No change in the score");
  });

  it("shortens long or odd repo names and keeps them as text", () => {
    const odd = `<img src=x onerror=alert(1)>${"a".repeat(80)}`;
    const input = profile([bare(odd), bare("Fin-Track")], { contributions: weeklyContributions(20) });
    const change = explainChange(snapshotOf(input, "2026-09-01T00:00:00.000Z"), snapshotOf(patched(input, odd, "tests"), "2026-10-01T00:00:00.000Z"))!;
    const sentence = change.reasons.find((reason) => reason.signalId === "tests")!.sentence;
    expect(sentence.length).toBeLessThan(70);
    expect(sentence).toContain("…");
  });
});

describe("helpers", () => {
  it("keys evidence the same way across analyses", () => {
    expect(evidenceKey("technologies", { repo: "a", detail: "Docker — 2 repo(s)" })).toBe("Docker");
    expect(evidenceKey("categories", { repo: "(profile)", detail: "Backend: Express.js, FastAPI" })).toBe("Backend");
    expect(evidenceKey("integration-breadth", { repo: "a", detail: "auth (+2 more repos)" })).toBe("auth");
    expect(evidenceKey("consistency", { repo: "(profile)", detail: "20 of the last 52 weeks with contributions (80 total)" })).toBe("20 weeks");
    expect(evidenceKey("tests", { repo: "DriveEase", detail: "tests/ directory" })).toBe("DriveEase");
  });

  it("joins names", () => {
    expect(joinNames(["A"])).toBe("A");
    expect(joinNames(["A", "B"])).toBe("A and B");
    expect(joinNames(["A", "B", "C", "D"])).toBe("A, B and 2 more");
  });
});
