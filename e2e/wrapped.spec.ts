import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { CACHED_USER, SECOND_USER, UNCACHED_USER } from "./config";

/**
 * The slides of Year in code. The seeded report carries the demo's
 * contribution calendar; the second profile has none, so it has no slides.
 * Reduced motion makes every slide render finished and stops auto-advance,
 * so the checks don't race the clock.
 */

test.use({ reducedMotion: "reduce" });

test("the Play button opens the slides; arrow keys move through it and Esc closes it", async ({ page }) => {
  await page.goto(`/report/${CACHED_USER}/story`);
  const button = page.getByTestId("wrapped-button");
  await button.press("Enter");

  const story = page.getByRole("dialog", { name: `Year in code for @${CACHED_USER}` });
  await expect(story).toBeVisible();
  const slide = story.getByTestId("wrapped-slide");
  await expect(slide).toHaveAttribute("data-slide", "intro");
  await expect(slide.getByText("Oct 2025 – Oct 2026")).toBeVisible();
  // Reduced motion: nothing to pause.
  await expect(story.getByTestId("wrapped-pause")).toHaveCount(0);

  await page.keyboard.press("ArrowRight");
  await expect(slide).toHaveAttribute("data-slide", "total");
  await expect(slide).toContainText("contributions");
  await page.keyboard.press("ArrowRight");
  await expect(slide).toHaveAttribute("data-slide", "streak");
  await expect(slide).toContainText("days in a row");
  await page.keyboard.press("ArrowLeft");
  await expect(slide).toHaveAttribute("data-slide", "total");

  await page.keyboard.press("Escape");
  await expect(story).toBeHidden();
  await expect(button).toBeFocused();
});

test("an old /wrapped link plays the slides and saves a card on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto(`/report/${CACHED_USER}/wrapped`);
  const story = page.getByTestId("wrapped");
  await expect(story).toBeVisible();
  // The #play is used up, so a reload doesn't play again.
  await expect(page).toHaveURL(new RegExp(`/report/${CACHED_USER}/story$`));
  const slide = story.getByTestId("wrapped-slide");
  for (let step = 0; step < 12; step += 1) {
    const current = await slide.getAttribute("data-slide");
    if (current === "card") break;
    await page.keyboard.press("ArrowRight");
    await expect(slide).not.toHaveAttribute("data-slide", current ?? "");
  }
  await expect(slide).toHaveAttribute("data-slide", "card");
  await expect(story.getByTestId("wrapped-card")).toContainText("Longest streak");
  const download = story.getByRole("link", { name: "Download image" });
  await expect(download).toHaveAttribute("href", `/api/wrapped/${CACHED_USER}/card`);

  const [card] = await Promise.all([page.waitForEvent("download"), download.press("Enter")]);
  expect(card.suggestedFilename()).toBe(`devpulse-year-${CACHED_USER}.png`);
  const png = await readFile(await card.path());
  expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  expect(png.readUInt32BE(16)).toBe(1080);
  expect(png.readUInt32BE(20)).toBe(1920);

  // The page behind the slides links back to the report.
  await page.keyboard.press("Escape");
  await expect(page.getByRole("link", { name: "Full report" })).toHaveAttribute("href", `/report/${CACHED_USER}`);
});

test("a profile without a calendar shows its timeline and no made-up year", async ({ page }) => {
  await page.goto(`/report/${SECOND_USER}/wrapped`);
  await expect(page.getByRole("heading", { name: /^(Every year|How it started)$/ })).toBeVisible();
  await expect(page.getByTestId("last-year")).toHaveCount(0);
  await expect(page.getByTestId("wrapped")).toHaveCount(0);
});

test("the sample's share image renders", async ({ request }) => {
  const sample = await request.get("/api/wrapped/sample-card");
  expect(sample.headers()["content-type"]).toBe("image/png");
});

test("Year in code needs a stored report", async ({ page, request }) => {
  await page.goto(`/report/${UNCACHED_USER}/wrapped`);
  await expect(page).toHaveURL(new RegExp(`/report/${UNCACHED_USER}(#play)?$`));
  expect((await request.get(`/api/wrapped/${UNCACHED_USER}/card`)).status()).toBe(404);
  expect((await request.get("/api/wrapped/not%20a%20user/card")).status()).toBe(400);
});
