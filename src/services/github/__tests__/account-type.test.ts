import { afterEach, describe, expect, it, vi } from "vitest";
import { getAccountType } from "../client";

afterEach(() => vi.unstubAllGlobals());

describe("GitHub account type lookup", () => {
  it("distinguishes organizations and missing logins", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(Response.json({ type: "Organization" }))
      .mockResolvedValueOnce(new Response(null, { status: 404 })));
    await expect(getAccountType("example-org")).resolves.toBe("Organization");
    await expect(getAccountType("missing-login")).resolves.toBeNull();
  });

  it("surfaces rate limits and service failures", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 429, headers: { "Retry-After": "45" } }))
      .mockResolvedValueOnce(new Response(null, { status: 503 })));
    await expect(getAccountType("example-org")).rejects.toMatchObject({ code: "GITHUB_RATE_LIMITED", retryAfterSeconds: 45 });
    await expect(getAccountType("example-org")).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });
});
