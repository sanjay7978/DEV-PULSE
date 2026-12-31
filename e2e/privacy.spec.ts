import { expect, test } from "@playwright/test";
import { CACHED_USER, DELETABLE_SESSION_TOKEN, E2E_PORT, REMOVED_USER } from "./config";

const BASE = `http://localhost:${E2E_PORT}`;

test("a removed profile has no report, card, badge or new analysis", async ({ page, request }) => {
  await page.goto(`/report/${REMOVED_USER}`);
  await expect(page.getByTestId("report-removed")).toContainText("asked not to have one");
  await expect(page.getByRole("meter")).toHaveCount(0);

  expect(await (await request.get(`/api/badge/${REMOVED_USER}`)).text()).toContain("not analyzed");
  expect((await request.get(`/api/card/${REMOVED_USER}`)).status()).toBe(404);
  const analyze = await request.post("/api/analyze", { data: { username: REMOVED_USER.toUpperCase() }, headers: { Origin: BASE } });
  expect(analyze.status()).toBe(403);
  expect((await analyze.json()).error.code).toBe("REPORT_REMOVED");
});

test("a report links to its removal, which hands out a code and checks GitHub before deleting", async ({ page }) => {
  await page.goto(`/report/${CACHED_USER}`);
  await page.getByRole("link", { name: "Remove this report" }).click();
  await expect(page.getByLabel("Your GitHub username")).toHaveValue(CACHED_USER);
  await page.getByRole("button", { name: "Get my code" }).click();
  await expect(page.getByTestId("removal-code")).toContainText(/devpulse-remove-[0-9a-f]{16}/);
  // The test server can't reach GitHub, so ownership can't be proven and nothing may be deleted.
  await page.getByRole("button", { name: "Check and remove my report" }).click();
  await expect(page.locator("main").getByRole("alert")).toBeVisible();
  await expect(page.getByTestId("removal-done")).toHaveCount(0);
  await page.goto(`/report/${CACHED_USER}`);
  await expect(page.getByTestId("report-removed")).toHaveCount(0);
  await expect(page.getByRole("meter").first()).toBeVisible();
});

test("removal rejects other origins and bad input", async ({ request }) => {
  expect((await request.post("/api/report-removal", { data: { username: CACHED_USER, step: "verify" }, headers: { Origin: "https://evil.example" } })).status()).toBe(403);
  expect((await request.post("/api/report-removal", { data: { username: "not a name", step: "code" }, headers: { Origin: BASE } })).status()).toBe(400);
});

test("deleting an account needs a second click, then signs the person out for good", async ({ page, context }) => {
  await context.addCookies([{ name: "session_token", value: DELETABLE_SESSION_TOKEN, url: BASE, httpOnly: true, sameSite: "Lax" }]);
  await page.goto("/account");
  await expect(page.getByText("leaving@example.com")).toBeVisible();
  await page.getByRole("button", { name: "Delete my account" }).click();
  await page.getByRole("button", { name: "Keep my account" }).click();
  await page.getByRole("button", { name: "Delete my account" }).click();
  await page.getByRole("button", { name: "Yes, delete everything" }).click();
  await page.waitForURL(`${BASE}/`);

  // Even the old cookie no longer opens anything.
  await context.addCookies([{ name: "session_token", value: DELETABLE_SESSION_TOKEN, url: BASE, httpOnly: true, sameSite: "Lax" }]);
  await page.goto("/account");
  await expect(page).toHaveURL(/signIn=%2Faccount/);
});

test("account deletion refuses signed-out and cross-origin requests", async ({ request }) => {
  expect((await request.delete("/api/account", { headers: { Origin: BASE } })).status()).toBe(401);
  expect((await request.delete("/api/account", { headers: { Origin: "https://evil.example" } })).status()).toBe(403);
});
