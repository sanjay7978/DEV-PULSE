import { describe, expect, it } from "vitest";
import demoReport from "@/lib/__tests__/fixtures/sample-report.json";
import { changeSinceFirst, changeSincePrevious, diffSnapshots } from "@/lib/score-diff";
import { snapshotFromResult } from "@/lib/score-history";
import { analysisResultSchema, type ScoreSnapshot } from "@/lib/schemas";

const snap = (overrides: Partial<ScoreSnapshot>): ScoreSnapshot => ({
  analyzedAt: "2026-03-01T00:00:00.000Z",
  scoringVersion: "2026.10.1",
  score: 60,
  categories: { repositoryQuality: 20, activity: 8 },
  technologies: ["Next.js", "React"],
  originalRepos: 10,
  ...overrides,
});

describe("diffSnapshots", () => {
  it("reports score, category, technology, and repo changes", () => {
    const change = diffSnapshots(
      snap({}),
      snap({ analyzedAt: "2026-06-01T00:00:00.000Z", score: 68, categories: { repositoryQuality: 24.5, activity: 8, engineeringPractices: 3 }, technologies: ["Docker", "React"], originalRepos: 12 }),
    );
    expect(change).toMatchObject({
      scoreDelta: 8,
      categories: [
        { id: "repositoryQuality", delta: 4.5 },
        { id: "engineeringPractices", delta: 3 },
      ],
      technologiesGained: ["Docker"],
      technologiesLost: ["Next.js"],
      originalReposDelta: 2,
    });
  });

  it("refuses to compare different scoring versions", () => {
    expect(diffSnapshots(snap({ scoringVersion: "2026.9.0" }), snap({}))).toBeNull();
  });
});

describe("history helpers", () => {
  const history = [
    snap({ analyzedAt: "2026-01-01T00:00:00.000Z", scoringVersion: "2026.9.0", score: 40 }),
    snap({ analyzedAt: "2026-03-01T00:00:00.000Z", score: 55 }),
    snap({ analyzedAt: "2026-05-01T00:00:00.000Z", score: 61 }),
    snap({ analyzedAt: "2026-07-01T00:00:00.000Z", score: 69 }),
  ];

  it("measures since the first snapshot of the latest version, ignoring older versions", () => {
    expect(changeSinceFirst(history)).toMatchObject({ scoreDelta: 14, previous: { analyzedAt: "2026-03-01T00:00:00.000Z" } });
  });

  it("measures since the previous analysis", () => {
    expect(changeSincePrevious(history)?.scoreDelta).toBe(8);
  });

  it("has nothing to compare with a single snapshot of the current version", () => {
    expect(changeSinceFirst(history.slice(0, 2))).toBeNull();
    expect(changeSincePrevious([])).toBeNull();
  });
});

describe("snapshotFromResult", () => {
  it("keeps code-backed non-language technologies and category scores", () => {
    const snapshot = snapshotFromResult(analysisResultSchema.parse(demoReport));
    expect(snapshot.technologies).toContain("PostgreSQL");
    expect(snapshot.technologies).not.toContain("TypeScript");
    expect(snapshot.technologies).not.toContain("Docker");
    expect(snapshot.categories.repositoryQuality).toBe(22);
    expect(snapshot.technologies).toEqual([...snapshot.technologies].sort());
  });
});
