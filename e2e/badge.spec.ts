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
    await page.getByRole("button", { name: "Embed badge" }).click();
    const dialog = page.getByRole("dialog", { name: "Add this score to a README" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("img", { name: /DevPulse score badge/ })).toBeVisible();
    await dialog.getByRole("radio", { name: "Flat" }).click();
    await expect(dialog.getByLabel("Markdown")).toHaveValue(new RegExp(`/api/badge/${CACHED_USER}\\)\\]\\(.*/report/${CACHED_USER}\\)$`));
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(dialog).toBeHidden();
  });
});
