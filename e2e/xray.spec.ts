import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { CACHED_USER, E2E_PORT, STORAGE_STATE } from "./config";

/**
 * Repo X-ray. bakery-ai-agent and Notes-Keeper are seeded by global-setup;
 * the e2e server can't reach GitHub, so any other repo shows the error state.
 */

const ORIGIN = `http://localhost:${E2E_PORT}`;
test.use({ reducedMotion: "reduce" });

test.describe("signed out", () => {
  test("a project card opens the diagram, boxes open their files, and Escape returns focus", async ({ page }) => {
    await page.goto(`/report/${CACHED_USER}#projects`);
    const button = page.locator("#project-bakery-ai-agent").getByTestId("xray-button");
    await button.press("Enter");

    const view = page.getByRole("dialog", { name: "bakery-ai-agent" });
    await expect(view).toBeVisible();
    await expect(view.getByTestId("xray-box")).toHaveCount(4);
    await expect(view.getByTestId("xray-files")).toHaveText("Drawn from 9 files");
    await expect(page).toHaveURL(/#xray=bakery-ai-agent$/);

    await view.locator('[data-layer="ai"]').click();
    const panel = view.getByTestId("xray-panel");
    await expect(panel).toContainText("AI");
    await expect(panel.getByRole("link", { name: "backend/gemini.js" })).toHaveAttribute("href", /\/bakery-ai-agent\/blob\/e2e0c0ffee[0-9a-f]+\/backend\/gemini\.js$/);
    await expect(panel.getByText("Gemini", { exact: true })).toBeVisible();

    // Keyboard: a box opens with Enter.
    await view.locator('[data-layer="data"]').focus();
    await page.keyboard.press("Enter");
    await expect(panel).toContainText("backend/database.js");
    await expect(view.getByRole("link", { name: "Sign in to explain the boxes" })).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(view).toBeHidden();
    await expect(button).toBeFocused();
    await expect(page).toHaveURL(/#projects$/);
  });

  test("the Overview and the dock open it directly, and it switches between projects", async ({ page }) => {
    await page.goto(`/report/${CACHED_USER}`);
    const view = page.getByTestId("xray-view");
    const shortcuts = page.getByTestId("xray-shortcuts").getByTestId("xray-button");
    await expect(shortcuts).toHaveCount(3);
    await shortcuts.first().click();
    await expect(view).toBeVisible();

    await view.getByLabel("Project to X-ray").selectOption("bakery-ai-agent");
    await expect(view.getByRole("heading", { name: "bakery-ai-agent" })).toBeVisible();
    await expect(view.getByTestId("xray-box")).toHaveCount(4);
    await expect(page).toHaveURL(/#xray=bakery-ai-agent$/);
    await page.keyboard.press("Escape");
    await expect(view).toBeHidden();
    await expect(shortcuts.first()).toBeFocused();

    await page.getByTestId("report-tabs").scrollIntoViewIfNeeded();
    await page.getByTestId("dock-xray").click();
    await expect(view).toBeVisible();
    await expect(view.getByLabel("Project to X-ray")).not.toHaveValue("");
  });

  test("PNG export reports a decode error and retries with a valid PNG", async ({ page }, testInfo) => {
    await page.addInitScript(() => {
      const decode = HTMLImageElement.prototype.decode;
      let failExport = true;
      HTMLImageElement.prototype.decode = function () {
        if (failExport && this.src.startsWith("data:image/svg+xml;charset=utf-8,")) {
          failExport = false;
          return Promise.reject(new DOMException("Image decode failed", "EncodingError"));
        }
        return decode.call(this);
      };
    });
    await page.goto(`/report/${CACHED_USER}#xray=bakery-ai-agent`);
    const view = page.getByTestId("xray-view");
    await view.getByRole("button", { name: "PNG", exact: true }).click();
    await expect(view.getByRole("alert")).toContainText("save this diagram");

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      view.getByRole("button", { name: "Retry PNG" }).click(),
    ]);
    expect(download.suggestedFilename()).toBe("bakery-ai-agent-xray.png");
    const pngPath = testInfo.outputPath("xray.png");
    await download.saveAs(pngPath);
    const png = await readFile(pngPath);
    expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
    expect(png.readUInt32BE(16)).toBeGreaterThan(680);
    expect(png.readUInt32BE(20)).toBeGreaterThan(200);
    await expect(view.getByRole("alert")).toHaveCount(0);
  });

  test("a #xray= link opens straight to it; tiny repos and unreachable ones say so", async ({ page }) => {
    await page.goto(`/report/${CACHED_USER}#xray=Notes-Keeper`);
    await expect(page.getByTestId("xray-too-small")).toBeVisible();

    // A fresh load (a hash-only change doesn't reload the page).
    await page.goto(`/report/${CACHED_USER}?from=link#xray=DriveEase`);
    await expect(page.getByTestId("xray-view").getByRole("alert")).toBeVisible();
  });

  test("the API only reads repos in the report; the landing demo has no X-ray buttons", async ({ page, request }) => {
    const ok = await request.get(`/api/xray/${CACHED_USER}?repo=bakery-ai-agent`);
    expect(ok.status()).toBe(200);
    expect((await ok.json()).xray.boxes.map((box: { id: string }) => box.id)).toEqual(["client", "server", "data", "ai"]);
    expect((await request.get(`/api/xray/${CACHED_USER}?repo=someone-elses-repo`)).status()).toBe(404);
    expect((await request.get(`/api/xray/${CACHED_USER}?repo=../../etc`)).status()).toBe(400);
    expect((await request.get(`/api/xray/not-in-cache?repo=x`)).status()).toBe(404);
    expect((await request.post(`/api/xray/${CACHED_USER}/describe`, { headers: { Origin: ORIGIN }, data: { repo: "bakery-ai-agent" } })).status()).toBe(401);

    await page.goto("/");
    await expect(page.locator("#sample")).toBeVisible();
    await expect(page.locator("#sample").getByTestId("xray-button")).toHaveCount(0);
  });
});

test.describe("signed in", () => {
  test.use({ storageState: STORAGE_STATE });

  test("explaining the boxes without an AI key says it's unavailable", async ({ page }) => {
    await page.goto(`/report/${CACHED_USER}#xray=bakery-ai-agent`);
    const view = page.getByTestId("xray-view");
    await view.getByRole("button", { name: "Explain the boxes" }).click();
    await expect(view.getByText("AI descriptions aren't available right now")).toBeVisible();
  });
});
