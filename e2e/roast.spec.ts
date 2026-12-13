import { expect, test } from "@playwright/test";
import { CACHED_USER } from "./config";

/** Roast or toast: a rule-backed line about the profile, with the receipts, a share page and a share image. */

test.use({ reducedMotion: "reduce" });

test("the hero button opens a roast with receipts; another one and flip change it", async ({ page }) => {
  await page.goto(`/report/${CACHED_USER}#showcase`);
  await page.getByTestId("roast-button").click();
  const dialog = page.getByRole("dialog", { name: /Roast or toast/ });
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute("data-mode", "roast");
  // Reduced motion: the whole line shows at once.
  const line = dialog.getByTestId("roast-line");
  const text = await line.textContent();
  await expect(dialog.getByTestId("roast-typed")).toContainText(text!);
  await expect(dialog.getByTestId("roast-receipt")).not.toBeEmpty();

  const count = await dialog.getByTestId("roast-count").textContent();
  if (!count?.endsWith("of 1")) {
    await dialog.getByTestId("roast-next").click();
    await expect(line).not.toHaveText(text!);
    await expect(dialog.getByTestId("roast-count")).toContainText("2 of");
  }

  await dialog.getByTestId("roast-flip").click();
  await expect(dialog).toHaveAttribute("data-mode", "toast");
  await expect(dialog.getByRole("radio", { name: "Toast me" })).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

test("⌘K and the Showcase tab open it", async ({ page }) => {
  await page.goto(`/report/${CACHED_USER}`);
  const palette = page.getByRole("dialog", { name: "Command palette" });
  await expect(async () => {
    await page.keyboard.press("ControlOrMeta+k");
    await expect(palette).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await palette.getByLabel("Search commands").fill("roast");
  await palette.getByLabel("Search commands").press("Enter");
  const dialog = page.getByRole("dialog", { name: /Roast or toast/ });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");

  await page.getByRole("radio", { name: "Share" }).click();
  await page.getByTestId("roast-button").click();
  await expect(dialog).toBeVisible();
});

test("the share page shows one line and clamps bad links; unknown users go to the report", async ({ page }) => {
  await page.goto(`/report/${CACHED_USER}/roast?mode=toast&n=1`);
  const quote = page.getByTestId("roast-quote");
  await expect(quote).toHaveAttribute("data-mode", "toast");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`@${CACHED_USER}'s toast`);
  await expect(page.getByTestId("roast-receipt")).not.toBeEmpty();
  const image = page.locator('meta[property="og:image"]');
  await expect(image).toHaveAttribute("content", new RegExp(`/api/roast/${CACHED_USER}\\?mode=toast&n=1`));

  await page.goto(`/report/${CACHED_USER}/roast?mode=nonsense&n=9999`);
  await expect(quote).toHaveAttribute("data-mode", "roast");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`@${CACHED_USER}'s roast`);
  await expect(page.getByText(/^(\d+) of \1$/)).toBeVisible();

  await page.getByTestId("roast-page-flip").click();
  await expect(page).toHaveURL(new RegExp(`/report/${CACHED_USER}/roast\\?mode=toast&n=1$`));

  await page.goto("/report/not-in-cache/roast");
  await expect(page).toHaveURL(/\/report\/not-in-cache$/);
});

test("the share image renders for a stored report and 404s otherwise", async ({ request }) => {
  const image = await request.get(`/api/roast/${CACHED_USER}?mode=roast&n=1`);
  expect(image.status()).toBe(200);
  expect(image.headers()["content-type"]).toContain("image/png");
  expect((await request.get("/api/roast/not-in-cache")).status()).toBe(404);
});

test("the landing sample roasts without a share link or proofs", async ({ page }) => {
  await page.goto("/");
  const showcase = page.getByTestId("feature-bento");
  await showcase.getByRole("tab", { name: /Share/ }).click();
  await showcase.getByRole("button", { name: /Roast or toast/ }).click();
  const dialog = page.getByRole("dialog", { name: /Roast or toast/ });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId("roast-line")).not.toBeEmpty();
  await expect(dialog.getByTestId("proof-button")).toHaveCount(0);
  await dialog.getByTestId("roast-share").click();
  await expect(page.getByText("Analyze your own profile to get a share link")).toBeVisible();
});
