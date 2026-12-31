import { expect, test } from "@playwright/test";
import { CACHED_USER, STORAGE_STATE } from "./config";

/** Security headers: sent on every kind of response, and no page breaks its own policy. */

test("pages, APIs and files carry the headers", async ({ request }) => {
  for (const path of ["/", `/report/${CACHED_USER}`, "/api/auth/session-that-does-not-exist", "/icon.svg"]) {
    const headers = (await request.get(path)).headers();
    expect(headers["content-security-policy"], path).toContain("frame-ancestors 'none'");
    expect(headers["x-frame-options"], path).toBe("DENY");
    expect(headers["x-content-type-options"], path).toBe("nosniff");
    expect(headers["x-powered-by"], path).toBeUndefined();
  }
});

test("the README badge keeps its own stricter policy", async ({ request }) => {
  const policy = (await request.get(`/api/badge/${CACHED_USER}`)).headers()["content-security-policy"];
  expect(policy).toContain("default-src 'none'");
});

test.describe("signed in", () => {
  test.use({ storageState: STORAGE_STATE });

  test("no page violates the policy", async ({ page }) => {
    const violations: string[] = [];
    page.on("console", (message) => {
      if (/Content Security Policy|Permissions policy/i.test(message.text())) violations.push(`${page.url()}: ${message.text()}`);
    });
    for (const path of ["/", "/trust", "/dashboard", "/compare", "/shortlist", "/resume-check", "/account", `/report/${CACHED_USER}`, `/report/${CACHED_USER}/story`, `/report/${CACHED_USER}/card`, `/report/${CACHED_USER}/wrapped`, `/report/${CACHED_USER}/symphony`]) {
      await page.goto(path);
      await page.waitForLoadState("load");
    }
    expect(violations).toEqual([]);
  });
});
