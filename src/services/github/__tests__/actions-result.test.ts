import { describe, expect, it } from "vitest";
import { actionsResult } from "@/services/github/profile";

const suite = (slug: string, conclusion: string | null, status = "COMPLETED") => ({ app: { slug }, conclusion, status });
const commit = (suites: ReturnType<typeof suite>[]) => ({ committedDate: "2026-10-01T00:00:00Z", messageHeadline: "x", author: null, checkSuites: { nodes: suites } });

describe("actionsResult", () => {
  it("reads only completed GitHub Actions suites", () => {
    expect(actionsResult(commit([suite("github-actions", "SUCCESS")]))).toBe("success");
    expect(actionsResult(commit([suite("vercel", "SUCCESS")]))).toBeNull();
    expect(actionsResult(commit([suite("github-actions", null, "IN_PROGRESS")]))).toBeNull();
    expect(actionsResult(commit([suite("github-actions", "SKIPPED")]))).toBeNull();
  });

  it("calls a commit failing when any workflow failed", () => {
    expect(actionsResult(commit([suite("github-actions", "SUCCESS"), suite("github-actions", "FAILURE")]))).toBe("failure");
    expect(actionsResult(commit([suite("github-actions", "TIMED_OUT")]))).toBe("failure");
  });
});
