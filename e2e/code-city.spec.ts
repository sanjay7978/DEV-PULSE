import { expect, type Page, test } from "@playwright/test";
import { CACHED_USER } from "./config";

/** Code City: the repos as an isometric city in the Projects tab. */

test.use({ reducedMotion: "reduce" });

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  return errors;
}

test("every repo is a focusable building with its details", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto(`/report/${CACHED_USER}#projects`);
  const city = page.getByTestId("code-city");
  await expect(city).toBeVisible();
  const buildings = city.locator("[data-building]");
  expect(await buildings.count()).toBeGreaterThan(3);

  const first = buildings.first();
  const name = await first.getAttribute("data-building");
  await first.focus();
  await expect(city.getByTestId("city-panel")).toContainText(name!);

  // Pin it, then jump to its card in the projects grid.
  await page.keyboard.press("Enter");
  await expect(first).toHaveAttribute("aria-pressed", "true");
  await city.getByRole("button", { name: "Open in Projects" }).click();
  await expect(page.locator(`#project-${name}`)).toBeInViewport();
  expect(errors).toEqual([]);
});

test("the city turns, goes dark, opens fullscreen and downloads", async ({ page }) => {
  await page.goto(`/report/${CACHED_USER}#projects`);
  const city = page.getByTestId("code-city");
  const order = () => city.locator("[data-building]").evaluateAll((items) => items.map((item) => item.getAttribute("data-building")).join(","));

  const before = await order();
  await city.getByTestId("city-rotate").click();
  await city.getByTestId("city-rotate").click();
  expect(await order()).not.toBe(before);

  // At night, only buildings with tests have lit windows.
  await city.getByTestId("city-night").click();
  await expect(city.getByTestId("city-night")).toHaveAttribute("aria-pressed", "true");
  const lit = await city.locator(".city-lit").count();
  const tested = await city.locator("[data-building]").evaluateAll((items) => items.filter((item) => item.getAttribute("aria-label")?.includes(", tests")).length);
  expect(lit).toBe(tested);

  const [download] = await Promise.all([page.waitForEvent("download"), city.getByTestId("city-download").click()]);
  expect(download.suggestedFilename()).toBe(`${CACHED_USER}-code-city.png`);

  await city.getByTestId("city-fullscreen").click();
  const dialog = page.getByRole("dialog", { name: "Code City, fullscreen" });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator("[data-building]").first()).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

test("the time machine hides repos that didn't exist yet", async ({ page }) => {
  await page.goto(`/report/${CACHED_USER}#projects`);
  const city = page.getByTestId("code-city");
  await city.getByTestId("city-time").fill("0");
  const unbuilt = await city.locator(".city-unbuilt").count();
  expect(unbuilt).toBeGreaterThan(0);
  await city.getByTestId("city-time").fill("1000");
  await expect(city.locator(".city-unbuilt")).toHaveCount(0);
});

test("⌘K reaches the city, and it renders without JavaScript", async ({ page, browser }) => {
  await page.goto(`/report/${CACHED_USER}`);
  const palette = page.getByRole("dialog", { name: "Command palette" });
  await expect(async () => {
    await page.keyboard.press("ControlOrMeta+k");
    await expect(palette).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await palette.getByLabel("Search commands").fill("code city");
  await palette.getByLabel("Search commands").press("Enter");
  await expect(page.getByRole("tab", { name: "Projects" })).toHaveAttribute("aria-selected", "true");

  const context = await browser.newContext({ javaScriptEnabled: false });
  const noJs = await context.newPage();
  await noJs.goto(`/report/${CACHED_USER}`);
  expect(await noJs.locator("svg[data-city] [data-building]").count()).toBeGreaterThan(3);
  await context.close();
});
