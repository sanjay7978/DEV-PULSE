import { expect, test } from "@playwright/test";
import { CACHED_USER, LEGACY_USER, SECOND_USER } from "./config";

/** The score timeline on the overview: points and entries select an analysis, ⌘K jumps there, and old snapshots fall back to totals. */

test.use({ reducedMotion: "reduce" });

test("each analysis can be picked from the chart or the list, by mouse or keyboard", async ({ page }) => {
  await page.goto(`/report/${CACHED_USER}`);
  const timeline = page.getByTestId("score-timeline");
  const detail = timeline.getByTestId("timeline-detail");
  await expect(detail).toContainText("Added tests to kernel-log-root-cause-analyzer");

  // The first analysis has nothing before it.
  await timeline.getByTestId("timeline-entry").nth(1).click();
  await expect(detail).toContainText("First analysis on");

  // Arrow keys move between points; focusing a point selects it.
  const points = timeline.getByTestId("timeline-point");
  await points.first().focus();
  await page.keyboard.press("ArrowRight");
  await expect(points.nth(1)).toBeFocused();
  await expect(detail).toContainText("Added tests to kernel-log-root-cause-analyzer");
});

test("⌘K jumps to the score timeline", async ({ page }) => {
  await page.goto(`/report/${CACHED_USER}#skills`);
  await expect(page.getByRole("tab", { name: /^Skills/ })).toHaveAttribute("aria-selected", "true");
  // The card (and its command) arrives with the score history.
  await expect(page.getByTestId("score-timeline-section")).toBeAttached();
  const palette = page.getByRole("dialog", { name: "Command palette" });
  await expect(async () => {
    await page.keyboard.press("ControlOrMeta+k");
    await expect(palette).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await palette.getByLabel("Search commands").fill("score timeline");
  await palette.getByLabel("Search commands").press("Enter");
  await expect(page.getByRole("tab", { name: /^Overview/ })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("score-timeline-section")).toBeInViewport();
});

test("snapshots recorded before the timeline fall back to totals", async ({ page }) => {
  await page.goto(`/report/${SECOND_USER}`);
  const timeline = page.getByTestId("score-timeline");
  await expect(timeline.getByTestId("score-timeline-because")).toHaveText("Latest: +8 since the last analysis");
  const fallback = timeline.getByTestId("timeline-fallback");
  await expect(fallback).toContainText("+ Tailwind CSS (code-backed)");
  await expect(fallback).toContainText("+2 original repos");
});

test("a profile analyzed once shows no timeline, and the menu says when it appears", async ({ page }) => {
  const history = page.waitForResponse((response) => response.url().includes(`/api/score-history/${LEGACY_USER}`));
  await page.goto(`/report/${LEGACY_USER}`);
  expect((await (await history).json()).snapshots).toHaveLength(1);
  await expect(page.getByTestId("fix-plan-section")).toBeVisible();
  await expect(page.getByTestId("score-timeline-section")).toHaveCount(0);

  await page.getByTestId("report-tabs").scrollIntoViewIfNeeded();
  await page.getByTestId("dock-all").click();
  const launcher = page.getByRole("dialog", { name: "All features" });
  await launcher.getByRole("button", { name: /^Score timeline/ }).click();
  await expect(page.getByText("The score timeline appears once this profile has been analyzed twice")).toBeVisible();
});
