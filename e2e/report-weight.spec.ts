import { expect, test } from "@playwright/test";
import { CACHED_USER, STORAGE_STATE } from "./config";

/**
 * The report stays light on first load: heavy tabs and dialogs render only
 * when opened, the constellation's SVG fallback leaves once the canvas draws,
 * and printing still brings everything back.
 */

/** Was about 7,400 before panels and dialogs rendered on demand. */
const DOM_BUDGET = 3_500;
const LAZY_PANELS = ["skills", "projects", "code", "showcase"];
const elementCount = (page: import("@playwright/test").Page) => page.evaluate(() => document.querySelectorAll("*").length);

test.use({ reducedMotion: "reduce" });

const VIEWERS: [string, string | { cookies: []; origins: [] }][] = [
  ["a visitor", { cookies: [], origins: [] }],
  ["the signed-in owner", STORAGE_STATE],
];
for (const [who, storageState] of VIEWERS) {
  test.describe(who, () => {
    test.use({ storageState });
    test(`the report loads under ${DOM_BUDGET} elements`, async ({ page }) => {
      await page.goto(`/report/${CACHED_USER}`);
      // On load, with the static sky still in place, and again once the canvas has replaced it.
      const onLoad = await elementCount(page);
      test.info().annotations.push({ type: "elements on load", description: String(onLoad) });
      expect(onLoad).toBeLessThan(DOM_BUDGET);
      await page.getByTestId("constellation").scrollIntoViewIfNeeded();
      await expect(page.getByTestId("constellation-stage")).toHaveAttribute("data-ready", "true");
      await expect(page.locator("[data-sky-fallback]")).toHaveCount(0);
      expect(await elementCount(page)).toBeLessThan(DOM_BUDGET);
    });
  });
}

test("heavy tabs render the first time they open and stay rendered", async ({ page }) => {
  await page.goto(`/report/${CACHED_USER}`);
  const projects = page.locator('[data-tab-panel="projects"]');
  await expect(projects.getByTestId("project-card")).toHaveCount(0);
  await page.getByRole("tab", { name: /^Projects/ }).click();
  await expect(projects.getByTestId("project-card").first()).toBeVisible();
  await page.getByRole("tab", { name: /^Overview/ }).click();
  await expect(projects).toBeHidden();
  expect(await projects.getByTestId("project-card").count()).toBeGreaterThan(0);
});

test("closed dialogs are empty until opened", async ({ page }) => {
  await page.goto(`/report/${CACHED_USER}`);
  const launcher = page.getByTestId("feature-launcher");
  expect(await launcher.evaluate((dialog) => dialog.childElementCount)).toBe(0);
  await page.evaluate(() => window.dispatchEvent(new Event("devpulse:open-launcher")));
  await expect(launcher.getByRole("heading").first()).toBeVisible();
});

test("printing renders every tab and the static sky", async ({ page }) => {
  await page.goto(`/report/${CACHED_USER}`);
  await page.getByTestId("constellation").scrollIntoViewIfNeeded();
  await expect(page.locator("[data-sky-fallback]")).toHaveCount(0);
  await page.emulateMedia({ media: "print" });
  for (const id of LAZY_PANELS) {
    await expect.poll(() => page.locator(`[data-tab-panel="${id}"] > *`).count(), { message: id }).toBeGreaterThan(1);
  }
  await expect(page.locator("[data-sky-fallback] svg")).toHaveCount(1);
});

test("going to another page shows the progress bar until it is on screen", async ({ page }) => {
  await page.goto("/trust");
  // Hold the report's server response so the bar is visible for a moment.
  await page.route(`**/report/${CACHED_USER}?*`, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 800));
    await route.continue();
  });
  const bar = page.getByTestId("navigation-progress");
  await expect(bar).toHaveCount(0);
  const palette = page.getByRole("dialog", { name: "Command palette" });
  await expect(async () => {
    await page.keyboard.press("ControlOrMeta+k");
    await expect(palette).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await palette.getByLabel("Search commands").fill(CACHED_USER);
  await expect(palette.getByRole("option").first()).toContainText(CACHED_USER);
  await palette.getByLabel("Search commands").press("Enter");
  await expect(bar).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/report/${CACHED_USER}$`));
  await expect(page.getByTestId("report-tabs")).toBeVisible();
  await expect(bar).toHaveCount(0);
});
