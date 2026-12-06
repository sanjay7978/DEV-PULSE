import { describe, expect, it } from "vitest";
import { curve, SCORING_CONFIG, toward } from "../config";

describe("curve", () => {
  it("is 0 at 0, ~0.81 at the target and 1 from 1.5× the target", () => {
    expect(curve(0, 8)).toBe(0);
    expect(curve(8, 8)).toBeCloseTo(0.81, 2);
    expect(curve(12, 8)).toBeCloseTo(1, 6);
    expect(curve(40, 8)).toBe(1);
  });

  it("has diminishing returns: each extra repo is worth less", () => {
    const gains = [1, 2, 3, 4, 5, 6].map((value) => curve(value, 5) - curve(value - 1, 5));
    for (let index = 1; index < gains.length; index += 1) expect(gains[index]).toBeLessThan(gains[index - 1]);
  });

  it("is never more generous than linear saturation at the old, lower targets", () => {
    const old: Array<[keyof typeof SCORING_CONFIG.targets, number]> = [
      ["readmes", 3], ["docs", 3], ["demos", 2], ["licenses", 3], ["metadata", 4], ["multiLayer", 2], ["integrationBreadth", 6],
      ["substantialCode", 3], ["technologies", 12], ["activeWeeks", 26], ["sustained", 2], ["tests", 2], ["ci", 2], ["typed", 2], ["containers", 1],
    ];
    for (const [target, previous] of old) {
      for (let value = 1; value <= 60; value += 1) {
        expect(toward(value, target), `${target} at ${value}`).toBeLessThanOrEqual(Math.min(1, value / previous) + 1e-9);
      }
    }
  });

  it("ignores negative, NaN and zero-target input", () => {
    expect(curve(-3, 5)).toBe(0);
    expect(curve(Number.NaN, 5)).toBe(0);
    expect(curve(3, 0)).toBe(0);
  });

  it("raises every target the plan named", () => {
    expect(SCORING_CONFIG.targets).toMatchObject({ readmes: 8, docs: 6, demos: 5, licenses: 6, multiLayer: 5, integrationBreadth: 8 });
  });
});
