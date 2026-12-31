import { describe, expect, it } from "vitest";
import { NOW, profile, repo } from "@/engine/__tests__/fixtures";
import { FIX_KINDS } from "@/engine/fix-kinds";
import { fixPlan } from "@/engine/fix-plan";
import { fixPlanSchema } from "@/lib/schemas";
import { fixDetail, fixLink, fixPlanNote, fixPlanSummary, fixTitle, type FixStepDto } from "../fix-plan";

function step(overrides: Partial<FixStepDto> = {}): FixStepDto {
  return {
    repo: "orders-api",
    url: "https://github.com/dev/orders-api",
    branch: "main",
    kind: "ci",
    ecosystem: "node",
    effortMinutes: 10,
    gain: 3,
    scoreAfter: 50,
    signals: [{ id: "ci", label: "CI", delta: 1.5 }],
    file: { path: ".github/workflows/ci.yml", content: "name: CI\non: push # & more\n", mode: "create" },
    ...overrides,
  };
}

describe("fixLink", () => {
  it("opens GitHub's new-file editor prefilled with the exact file", () => {
    const link = fixLink(step({ branch: "dev/next" }));
    const url = new URL(link.href);
    expect(url.pathname).toBe("/dev/orders-api/new/dev%2Fnext");
    expect(url.searchParams.get("filename")).toBe(".github/workflows/ci.yml");
    expect(url.searchParams.get("value")).toBe("name: CI\non: push # & more\n");
  });

  it("falls back to main when the branch is unknown", () => {
    expect(fixLink(step({ branch: null })).href).toContain("/new/main?");
  });

  it("uses the license picker, the editor for README changes, and the repo page for settings", () => {
    expect(fixLink(step({ kind: "license", file: null })).href).toBe("https://github.com/dev/orders-api/community/license/new?branch=main&template=mit");
    expect(fixLink(step({ kind: "readme", file: { path: "README.md", content: "x", mode: "append" } })).href).toBe(
      "https://github.com/dev/orders-api/edit/main/README.md",
    );
    expect(fixLink(step({ kind: "about", file: null })).href).toBe("https://github.com/dev/orders-api");
  });
});

describe("words", () => {
  it("has a title and a detail for every kind", () => {
    for (const kind of FIX_KINDS) {
      expect(fixTitle(step({ kind }))).toContain("orders-api");
      expect(fixDetail(step({ kind })).length).toBeGreaterThan(20);
    }
  });

  it("summarises the plan", () => {
    const plan = { before: 52, after: 55, points: 1.4, steps: [step({ gain: 1.4 })] };
    expect(fixPlanSummary(plan)).toBe("+1.4 points with this change");
    expect(fixPlanNote(plan)).toContain("goes from 52 to 55");
    expect(fixPlanNote({ ...plan, after: 52 })).toContain("stays at 52");
  });

  it("says that an older plan's gains are rounded", () => {
    const old = { before: 40, after: 47, steps: [step(), step()] };
    expect(fixPlanSchema.parse(old).points).toBeUndefined();
    expect(fixPlanSummary(old)).toBe("40 → 47 with these 2 changes");
    expect(fixPlanNote(old)).toContain("rounded to whole points");
  });
});

describe("wire format", () => {
  it("a real engine plan passes the schema, and its files fit in a URL", () => {
    const repos = ["a", "b"].map((name) =>
      repo({ name, languages: { JavaScript: 60_000 }, rootEntries: [], files: { packageJson: JSON.stringify({ name, dependencies: { express: "1" } }) } }),
    );
    const plan = fixPlanSchema.parse(fixPlan(profile(repos), NOW));
    expect(plan.steps.length).toBeGreaterThan(0);
    for (const item of plan.steps) expect(fixLink(item).href.length).toBeLessThan(4_000);
  });
});
