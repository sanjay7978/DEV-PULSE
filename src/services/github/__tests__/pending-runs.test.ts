import { describe, expect, it } from "vitest";
import { unfinishedRuns } from "../profile";

const CI = ".github/workflows/ci.yml";
const suite = (status: string, conclusion: string | null, path = CI) => ({ app: { slug: "github-actions" }, status, conclusion, workflowRun: { file: { path } }, checkRuns: null });
const commit = (oid: string, ...suites: ReturnType<typeof suite>[]) => ({ oid, committedDate: `2026-10-0${oid}T00:00:00Z`, messageHeadline: "x", author: null, checkSuites: { nodes: suites } });
const running = suite("IN_PROGRESS", null);
const passed = suite("COMPLETED", "SUCCESS");
const head = (...suites: ReturnType<typeof suite>[]) => ({ oid: "9", testSuites: { nodes: suites } });

describe("unfinishedRuns", () => {
  it("finds the newest earlier commit where the running workflow finished", () => {
    const recent = [commit("9", running), commit("8", running), commit("7", passed), commit("6", passed)];
    expect(unfinishedRuns(head(running), recent, [CI])).toEqual([{ path: CI, oid: "7", committedAt: "2026-10-07T00:00:00Z" }]);
  });

  it("stops at a failed run instead of looking for an older pass", () => {
    expect(unfinishedRuns(head(suite("QUEUED", null)), [commit("8", suite("COMPLETED", "FAILURE")), commit("7", passed)], [CI])).toMatchObject([{ oid: "8" }]);
  });

  it("skips runs cancelled by a newer push", () => {
    expect(unfinishedRuns(head(running), [commit("8", suite("COMPLETED", "CANCELLED")), commit("7", passed)], [CI])).toMatchObject([{ oid: "7" }]);
  });

  it("leaves a finished newest commit alone, and other workflows out", () => {
    const recent = [commit("7", passed)];
    expect(unfinishedRuns(head(suite("COMPLETED", "FAILURE")), recent, [CI])).toEqual([]);
    expect(unfinishedRuns(head(suite("COMPLETED", "FAILURE"), running), recent, [CI])).toEqual([]);
    expect(unfinishedRuns(head(suite("IN_PROGRESS", null, ".github/workflows/devpulse.yml")), recent, [CI])).toEqual([]);
    expect(unfinishedRuns(head(), recent, [CI])).toEqual([]);
    expect(unfinishedRuns(head(running), [], [CI])).toEqual([]);
  });
});
