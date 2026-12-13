import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { CACHED_USER, E2E_PORT, EXPIRED_RECRUITER_TOKEN, OTHER_RECRUITER_LINK_ID, RESUME_TEXT_FIXTURE, STORAGE_STATE } from "./config";

/**
 * Recruiter links: a private one-page brief at /r/<token>. The resume part is
 * re-checked on the server from the seeded claims, so this runs offline.
 */

const ORIGIN = `http://localhost:${E2E_PORT}`;
const RESUME = readFileSync(RESUME_TEXT_FIXTURE, "utf8");
const A4_HEIGHT_PX = 1123;

test.describe.serial("signed in", () => {
  test.use({ storageState: STORAGE_STATE, reducedMotion: "reduce" });
  let plainUrl = "";

  test("Share ▾ makes a link, and the brief shows the evidence", async ({ page, browser }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "clipboard", {
        value: { writeText: () => Promise.reject(new DOMException("Clipboard denied", "NotAllowedError")) },
      });
    });
    await page.goto(`/report/${CACHED_USER}`);
    await page.getByTestId("share-menu").click();
    await page.getByRole("menuitem", { name: /Recruiter link/ }).click();
    const dialog = page.getByTestId("recruiter-link-dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("radio", { name: "Backend" }).click();
    await dialog.getByTestId("create-recruiter-link").click();

    const created = dialog.getByTestId("created-link");
    await expect(created).toHaveText(/^\/r\/[A-Za-z0-9_-]{22}/);
    plainUrl = (await created.getAttribute("href"))!;
    const row = dialog.getByTestId("recruiter-link-list").locator("li");
    await expect(row).toHaveCount(1);
    await expect(dialog.getByLabel("Recruiter link URL")).toHaveValue(`${ORIGIN}${plainUrl}`);
    await row.getByRole("button", { name: "Copy link" }).click();
    await expect(row.getByLabel("Recruiter link URL")).toHaveValue(`${ORIGIN}${plainUrl}`);

    const recipient = await browser.newPage({ baseURL: ORIGIN, storageState: { cookies: [], origins: [] } });
    try {
      expect((await recipient.goto(plainUrl))?.status()).toBe(200);
      expect(await recipient.context().cookies()).toHaveLength(0);
      await expect(recipient.getByTestId("candidate-brief")).toBeVisible();
    } finally {
      await recipient.close();
    }

    const response = await page.goto(plainUrl);
    expect(response?.status()).toBe(200);
    expect(response?.headers()["cache-control"] ?? "").toMatch(/no-store|private/);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    const brief = page.getByTestId("candidate-brief");
    await expect(brief.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByTestId("brief-score")).toContainText(/\d+\/100/);
    await expect(brief).toContainText("Backend weighting");
    const projects = page.getByTestId("brief-project");
    expect(await projects.count()).toBeGreaterThan(0);
    expect(await projects.count()).toBeLessThanOrEqual(3);
    await expect(page.getByTestId("brief-proof").first()).toHaveAttribute("href", new RegExp(`^/report/${CACHED_USER}#proof=`));
    await expect(page.getByTestId("brief-resume")).toHaveCount(0);
    await expect(brief.getByRole("button", { name: /PDF/ })).toBeVisible();
  });

  test("prints to one page", async ({ page }) => {
    await page.goto(plainUrl);
    await page.emulateMedia({ media: "print" });
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    expect(height).toBeLessThanOrEqual(A4_HEIGHT_PX * 1.05);
  });

  test("a resume that links to this account adds the check, never the text", async ({ page }) => {
    await page.goto(`/report/${CACHED_USER}#resume`);
    await page.getByTestId("resume-recruiter-link").click();
    const dialog = page.getByTestId("recruiter-link-dialog");
    await expect(dialog.getByTestId("attach-resume")).toBeChecked();
    await dialog.getByRole("tab", { name: "Paste text" }).click();
    await dialog.getByLabel("Resume text").fill(RESUME);
    await dialog.getByTestId("create-recruiter-link").click();
    const created = dialog.getByTestId("created-link");
    await expect(created).toBeVisible({ timeout: 30_000 });

    await page.goto((await created.getAttribute("href"))!);
    await expect(page.getByTestId("brief-resume-summary")).toHaveText(/^\d+ of \d+ checkable claims \(skills and projects\) backed by code$/);
    // Contact details from the resume are never shown (or stored).
    await expect(page.getByTestId("candidate-brief")).not.toContainText("sanjay@example.com");
  });

  test("a resume for another account is refused", async ({ page }) => {
    await page.goto(`/report/${CACHED_USER}`);
    await page.getByTestId("share-menu").click();
    await page.getByRole("menuitem", { name: /Recruiter link/ }).click();
    const dialog = page.getByTestId("recruiter-link-dialog");
    await dialog.getByTestId("attach-resume").check();
    await dialog.getByRole("tab", { name: "Paste text" }).click();
    await dialog.getByLabel("Resume text").fill(RESUME.replace(`github.com/${CACHED_USER}`, "github.com/someone-else"));
    await dialog.getByTestId("create-recruiter-link").click();
    await expect(dialog.getByRole("alert")).toContainText(`must link to github.com/${CACHED_USER}`);
  });

  test("revoking makes the link stop opening", async ({ page, browser }) => {
    await page.goto(`/report/${CACHED_USER}`);
    await page.getByTestId("share-menu").click();
    await page.getByRole("menuitem", { name: /Recruiter link/ }).click();
    const list = page.getByTestId("recruiter-link-list").locator("li");
    await expect(list).toHaveCount(2);
    await list.filter({ hasText: "Backend" }).getByRole("button", { name: "Revoke" }).click();
    await expect(list).toHaveCount(1);
    const recipient = await browser.newPage({ baseURL: ORIGIN, storageState: { cookies: [], origins: [] } });
    try {
      expect((await recipient.goto(plainUrl))?.status()).toBe(404);
    } finally {
      await recipient.close();
    }
  });

  test("⌘K opens the dialog", async ({ page }) => {
    await page.goto(`/report/${CACHED_USER}`);
    const palette = page.getByRole("dialog", { name: "Command palette" });
    await expect(async () => {
      await page.keyboard.press("ControlOrMeta+k");
      await expect(palette).toBeVisible({ timeout: 1_000 });
    }).toPass();
    await palette.getByLabel("Search commands").fill("recruiter");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("recruiter-link-dialog")).toBeVisible();
  });
});

test.describe("guards", () => {
  test("visitors get 401, and an expired or unknown token is a 404", async ({ page, request }) => {
    expect((await request.post("/api/recruiter-links", { multipart: { username: CACHED_USER, role: "general", attachResume: "0" }, headers: { origin: ORIGIN } })).status()).toBe(401);
    expect((await request.get("/api/recruiter-links")).status()).toBe(401);
    expect((await page.goto(`/r/${EXPIRED_RECRUITER_TOKEN}`))?.status()).toBe(404);
    expect((await page.goto("/r/not-a-token"))?.status()).toBe(404);
  });

  test("the Share menu has no recruiter link for visitors", async ({ page }) => {
    await page.goto(`/report/${CACHED_USER}`);
    await page.getByTestId("share-menu").click();
    await expect(page.getByRole("menuitem", { name: /Copy share link/ })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: /Recruiter link/ })).toHaveCount(0);
  });

  test.describe("signed in", () => {
    test.use({ storageState: STORAGE_STATE });
    test("rejects cross-origin, unknown profiles and someone else's link", async ({ request }) => {
      const body = { username: CACHED_USER, role: "general", attachResume: "0" };
      expect((await request.post("/api/recruiter-links", { multipart: body, headers: { origin: "https://evil.example" } })).status()).toBe(403);
      expect((await request.post("/api/recruiter-links", { multipart: { ...body, username: "not-in-cache" }, headers: { origin: ORIGIN } })).status()).toBe(404);
      expect((await request.post("/api/recruiter-links", { multipart: { ...body, role: "wizard" }, headers: { origin: ORIGIN } })).status()).toBe(400);
      expect((await request.delete(`/api/recruiter-links/${OTHER_RECRUITER_LINK_ID}`, { headers: { origin: ORIGIN } })).status()).toBe(404);
      const list = await (await request.get("/api/recruiter-links")).json();
      expect(JSON.stringify(list)).not.toContain(OTHER_RECRUITER_LINK_ID);
    });
  });
});
