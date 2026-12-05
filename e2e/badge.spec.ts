import { expect, test } from "@playwright/test";
import { CACHED_USER } from "./config";

test.describe("README badge", () => {
  test("serves a cacheable SVG with the stored score", async ({ request }) => {
    const response = await request.get(`/api/badge/${CACHED_USER}`);
    expect(response.status()).toBe(200);
    const headers = response.headers();
    expect(headers["content-type"]).toContain("image/svg+xml");
    expect(headers["cache-control"]).toContain("s-maxage=3600");
    expect(headers["content-security-policy"]).toContain("default-src 'none'");
    expect(await response.text()).toMatch(/>\d{1,3}\/100</);
  });

  test("card style with role weighting", async ({ request }) => {
    const svg = await (await request.get(`/api/badge/${CACHED_USER}?style=card&theme=dark&role=backend`)).text();
    expect(svg).toContain("BACKEND");
    expect(svg).toContain("Backend stack fit");
  });

  test("unanalyzed profiles get a placeholder, not a broken image", async ({ request }) => {
    const response = await request.get("/api/badge/nobody-analyzed-this");
    expect(response.status()).toBe(200);
    expect(await response.text()).toContain("not analyzed");
  });

  test("the share page offers an embed snippet", async ({ page }) => {
    await page.goto(`/report/${CACHED_USER}`);
    await page.getByTestId("share-menu").click();
    await page.getByRole("menuitem", { name: /Embed badge/ }).click();
    const dialog = page.getByRole("dialog", { name: "Add this score to a README" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("img", { name: /DevPulse score badge/ })).toBeVisible();
    await dialog.getByRole("radio", { name: "Flat" }).click();
    await expect(dialog.getByLabel("Markdown")).toHaveValue(new RegExp(`/api/badge/${CACHED_USER}\\)\\]\\(.*/report/${CACHED_USER}\\)$`));
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(dialog).toBeHidden();
  });
});

test("the hero's Share menu works from the keyboard", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(`/report/${CACHED_USER}`);
  const button = page.getByTestId("share-menu");
  const menu = page.getByRole("menu", { name: "Share" });
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: /Copy share link/ })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(menu.getByRole("menuitem", { name: /Embed badge/ })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(button).toBeFocused();

  await page.keyboard.press("ArrowDown");
  // Wait for the menu to take focus before moving inside it.
  await expect(menu.getByRole("menuitem", { name: /Copy share link/ })).toBeFocused();
  await page.keyboard.press("End");
  await expect(menu.getByRole("menuitem", { name: /README cards/ })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(menu.getByRole("menuitem", { name: /Copy share link/ })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(menu).toBeHidden();
  await expect(page.getByText("Share link copied")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(new RegExp(`/report/${CACHED_USER}$`));
});
