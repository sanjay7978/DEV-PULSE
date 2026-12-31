import { expect, test } from "@playwright/test";
import { CACHED_USER, SECOND_USER, STORAGE_STATE } from "./config";

/** "Fix my profile" on the overview: unrounded gains, a GitHub link per change, ⌘K, and the fallback on older reports. */

test.use({ reducedMotion: "reduce" });

test("the overview lists each change with its unrounded gain and a prefilled GitHub link", async ({ page }) => {
  await page.goto(`/report/${CACHED_USER}`);
  const plan = page.getByTestId("fix-plan");
  await expect(plan).toBeVisible();
  await expect(page.getByTestId("fix-plan-summary")).toHaveText("+2.8 points with these 2 changes");
  await expect(plan).toContainText("The score shown rounds each category");
  await expect(plan.getByTestId("fix-step")).toHaveCount(2);
  await expect(plan.getByTestId("fix-gain").first()).toHaveText("+1.5");
  await expect(plan.getByRole("heading", { name: "Build and test kernel-log-root-cause-analyzer on every push" })).toBeVisible();

  const create = plan.getByTestId("fix-link").first();
  const href = new URL((await create.getAttribute("href")) ?? "");
  expect(href.pathname).toBe("/sanjay7978/kernel-log-root-cause-analyzer/new/main");
  expect(href.searchParams.get("filename")).toBe(".github/workflows/ci.yml");
  expect(href.searchParams.get("value")).toContain("run: pytest");
  await expect(plan.getByTestId("fix-link").nth(1)).toHaveAttribute("href", /\/community\/license\/new\?branch=main&template=mit$/);
  // Visitors can't re-check; that needs a signed-in session.
  await expect(plan.getByRole("button", { name: "Re-check GitHub" })).toHaveCount(0);
});

test("⌘K jumps to Fix my profile from another tab", async ({ page }) => {
  await page.goto(`/report/${CACHED_USER}#skills`);
  await expect(page.getByRole("tab", { name: /^Skills/ })).toHaveAttribute("aria-selected", "true");
  const palette = page.getByRole("dialog", { name: "Command palette" });
  await expect(async () => {
    await page.keyboard.press("ControlOrMeta+k");
    await expect(palette).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await palette.getByLabel("Search commands").fill("fix my profile");
  await palette.getByLabel("Search commands").press("Enter");
  await expect(page.getByRole("tab", { name: /^Overview/ })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("fix-plan-section")).toBeInViewport();
});

test.describe("signed in", () => {
  test.use({ storageState: STORAGE_STATE });

  test("offers a re-check, and an older report without a plan falls back to estimates", async ({ page }) => {
    await page.goto(`/report/${CACHED_USER}`);
    await expect(page.getByTestId("fix-plan").getByRole("button", { name: "Re-check GitHub" })).toBeVisible();

    await page.goto(`/report/${SECOND_USER}`);
    await expect(page.getByTestId("fix-plan")).toHaveCount(0);
    await expect(page.getByTestId("fix-plan-fallback")).toBeVisible();
  });
});
