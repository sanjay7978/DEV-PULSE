import { describe, expect, it } from "vitest";
import { windowStartFor } from "@/lib/rate-limit";
import { analyzeRequestSchema, githubUsernameSchema } from "@/lib/schemas";

describe("githubUsernameSchema", () => {
  it.each(["octocat", "a", "sindre-sorhus", "A1-b2", "x".repeat(39)])("accepts %s", (name) => {
    expect(githubUsernameSchema.safeParse(name).success).toBe(true);
  });

  it.each(["", "-lead", "trail-", "dou--ble", "has space", "x".repeat(40), "../etc", "a_b"])("rejects %j", (name) => {
    expect(githubUsernameSchema.safeParse(name).success).toBe(false);
  });

  it("trims whitespace", () => {
    expect(githubUsernameSchema.parse("  octocat ")).toBe("octocat");
  });
});

describe("analyzeRequestSchema", () => {
  it("rejects unknown fields", () => {
    expect(analyzeRequestSchema.safeParse({ username: "octocat", admin: true }).success).toBe(false);
  });
});

describe("windowStartFor", () => {
  it("aligns timestamps to fixed windows", () => {
    const hour = 3_600_000;
    expect(windowStartFor(Date.UTC(2026, 0, 1, 10, 59, 59), hour).toISOString()).toBe("2026-01-01T10:00:00.000Z");
    expect(windowStartFor(Date.UTC(2026, 0, 1, 11, 0, 0), hour).toISOString()).toBe("2026-01-01T11:00:00.000Z");
  });
});
