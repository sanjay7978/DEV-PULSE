import { describe, expect, it } from "vitest";
import { commitField } from "@/lib/commit-field";

describe("commitField", () => {
  it("draws exactly one square per commit while they fit", () => {
    for (const commits of [1, 2, 9, 367, 480]) {
      const field = commitField(commits);
      expect(field).toMatchObject({ squares: commits, unit: 1 });
      expect(field.columns * field.rows).toBeGreaterThanOrEqual(commits);
      expect(field.columns * (field.rows - 1)).toBeLessThan(commits);
    }
  });
  it("groups commits in round numbers beyond that", () => {
    expect([481, 2_400, 2_401, 48_000, 1_300_000].map((commits) => commitField(commits).unit)).toEqual([2, 5, 10, 100, 5_000]);
    for (const commits of [481, 5_001, 1_300_000]) expect(commitField(commits).squares).toBeLessThanOrEqual(480);
  });
});
