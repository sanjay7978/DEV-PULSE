import { describe, expect, it } from "vitest";
import { analyzeProfile } from "../index";
import { partialRead } from "../partial";
import type { ProfileInput, ReadGaps } from "../types";
import { NOW, strongProfile } from "./fixtures";

const NONE: ReadGaps = { repositories: false, details: [], authorship: [], trees: [], samples: [], maintenance: false };
const read = (input: ProfileInput) => partialRead(input, NOW, analyzeProfile(input, NOW));
const complete = analyzeProfile(strongProfile(), NOW).score;
const names = strongProfile().repos.map((repo) => repo.name);

/** The strong profile as it looks when GitHub drops the given parts. */
function dropped(gaps: Partial<ReadGaps>, change: Partial<ProfileInput> = {}): ProfileInput {
  const base = strongProfile();
  return {
    ...base,
    repos: base.repos.map((repo) => ({
      ...repo,
      ...(gaps.trees?.includes(repo.name) ? { tree: undefined, samples: undefined } : {}),
      ...(gaps.samples?.includes(repo.name) ? { samples: null } : {}),
      ...(gaps.authorship?.includes(repo.name) ? { commitCount: null, authoredCommitCount: null, earlyAuthoredCommits: null } : {}),
      ...(gaps.maintenance ? { releases: null, tags: null, closedIssues: null } : {}),
    })),
    readGaps: { ...NONE, ...gaps },
    ...change,
  };
}

describe("partialRead", () => {
  it("is null for a complete read and for snapshots from before gaps were tracked", () => {
    expect(read(strongProfile())).toBeNull();
    expect(read(dropped({}))).toBeNull();
  });

  const cases: Array<[string, ProfileInput, string]> = [
    ["file contents", dropped({ samples: names }), "files"],
    ["file trees", dropped({ trees: names }), "files"],
    ["commit counts", dropped({ authorship: names.slice(0, 4) }), "authorship"],
    ["releases and issues", dropped({ maintenance: true }), "maintenance"],
    ["the calendar", dropped({}, { contributions: null, mergedPullRequests: null }), "calendar"],
  ];
  for (const [name, input, part] of cases) {
    it(`gives a range around the complete score when ${name} are missing`, () => {
      const partial = read(input)!;
      expect(partial.missing).toEqual([part]);
      expect(partial.openEnded).toBe(false);
      expect(partial.low).toBeLessThan(partial.high);
      expect(partial.low).toBeLessThanOrEqual(complete);
      expect(partial.high).toBeGreaterThanOrEqual(complete);
    });
  }

  it("has no upper bound when repos were never opened", () => {
    expect(read(dropped({ repositories: true }))).toMatchObject({ openEnded: true, missing: ["repositories"] });
    expect(read(dropped({ details: ["unseen"] }))).toMatchObject({ openEnded: true, missing: ["details"] });
  });

  it("is null when the missing part can't change the score", () => {
    const input = dropped({ samples: ["forked"] });
    input.repos.push({ ...input.repos[0], name: "forked", isFork: true, samples: null });
    expect(read(input)).toBeNull();
  });
});
