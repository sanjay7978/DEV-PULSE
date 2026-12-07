import { describe, expect, it } from "vitest";
import { ATTACKS, EMPTY_STATE, type LabState, runLab } from "@/lib/trust-lab";

const attack = (id: string) => {
  const found = ATTACKS.find((item) => item.id === id)!;
  const result = runLab(found.state);
  return { result, verdict: found.verdict(result, found.state) };
};
const points = (state: LabState, id: string) => runLab(state).practices.find((practice) => practice.id === id)!.points;

describe("try to fool it", () => {
  it("a keyword-stuffed README is shown but never counted", () => {
    const { result, verdict } = attack("stuffed");
    expect(result.counted).toEqual([]);
    expect(result.mentioned.map((item) => item.name)).toEqual(expect.arrayContaining(["Kubernetes", "React", "TensorFlow"]));
    expect(result.mentioned.every((item) => item.source === "readme" || item.source === "topic")).toBe(true);
    expect(verdict).toMatch(/^14 technologies named\. 0 counted/);
  });

  it("lookalike packages don't count as the real ones", () => {
    expect(attack("lookalike").result.counted).toEqual([]);
  });

  it("a fork counts for nothing, whatever is in it", () => {
    const { result } = attack("fork");
    expect(result.classification).toBe("fork");
    expect(result.weight).toBe(0);
    expect(result.counted).toEqual([]);
    expect(result.practices.every((practice) => practice.points === 0)).toBe(true);
  });

  it("a tutorial clone is discounted to 25%", () => {
    expect(attack("tutorial").result).toMatchObject({ classification: "tutorial", weight: 0.25 });
  });

  it("npm's placeholder test script is not a test suite", () => {
    const { result } = attack("placeholder-test");
    expect(result.practices.find((practice) => practice.id === "tests")!.points).toBe(0);
    // Nor is a real test script on its own: tests count by test files with test cases.
    expect(points({ ...EMPTY_STATE, testScript: "vitest run" }, "tests")).toBe(0);
    expect(points({ ...EMPTY_STATE, testScript: "vitest run", testsFolder: true }, "tests")).toBeGreaterThan(0);
  });

  it("a repo mostly written by others is discounted", () => {
    const { result, verdict } = attack("borrowed");
    expect(result).toMatchObject({ classification: "low-authorship", weight: 0.1 });
    expect(verdict).toContain("authored 2 of 40 commits");
  });

  it("real evidence counts, each from a file", () => {
    const { result } = attack("real");
    expect(result.counted).toEqual([
      { name: "Docker", source: "config-file" },
      { name: "Express.js", source: "dependency" },
      { name: "GitHub Actions", source: "workflow" },
      { name: "PostgreSQL", source: "dependency" },
      { name: "React", source: "dependency" },
      { name: "Vitest", source: "dependency" },
    ]);
    expect(result.practices.filter((practice) => practice.id !== "secrets").every((practice) => practice.points > 0)).toBe(true);
    expect(result.practices.find((practice) => practice.id === "secrets")?.points).toBe(0);
    // One real repo: the stricter targets (config.ts) still give it a clear lead over the empty state.
    expect(result.delta).toBeGreaterThanOrEqual(12);
  });

  it("each toggle maps to the engine rule it claims", () => {
    expect(points({ ...EMPTY_STATE, dockerfile: true }, "containers")).toBeGreaterThan(0);
    expect(points({ ...EMPTY_STATE, workflow: true }, "ci")).toBeGreaterThan(0);
    expect(points({ ...EMPTY_STATE, tsconfig: true }, "type-safety")).toBeGreaterThan(0);
    expect(points({ ...EMPTY_STATE, testsFolder: true }, "tests")).toBeGreaterThan(0);
  });

  it("is deterministic and starts from zero", () => {
    expect(runLab(EMPTY_STATE).delta).toBe(0);
    for (const item of ATTACKS) expect(runLab(item.state)).toEqual(runLab(item.state));
  });

  it("refuses the proof attacks: empty tests, failing CI, a bulk upload, unused packages, a committed .env", () => {
    expect(attack("empty-tests").result.practices.find((practice) => practice.id === "tests")?.points).toBe(0);
    expect(attack("failing-ci").result.practices.find((practice) => practice.id === "ci")?.points).toBe(0);
    expect(attack("bulk").result.weight).toBe(0.3);
    expect(attack("unused").result.counted).toEqual([]);
    expect(attack("unused").verdict).toContain("3 packages declared, 0 counted");
    expect(attack("secret").result.practices.find((practice) => practice.id === "secrets")?.points).toBe(-2);
    expect(attack("secret").verdict).toContain("costs 2 practice points");
  });
});
