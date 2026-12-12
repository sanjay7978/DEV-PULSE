import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { CACHED_USER, SECOND_USER, UNCACHED_USER } from "./config";

/**
 * DevPulse Wrapped. The seeded report carries the demo's contribution
 * calendar; the second profile has none, so it gets the quiet-year story.
 * Reduced motion makes every slide render finished and stops auto-advance,
 * so the checks don't race the clock.
 */

test.use({ reducedMotion: "reduce" });

test("the hero button opens the story; arrow keys move through it and Esc closes it", async ({ page }) => {
  await page.goto(`/report/${CACHED_USER}#showcase`);
  const button = page.getByTestId("wrapped-button");
  await button.press("Enter");

  const story = page.getByRole("dialog", { name: `DevPulse Wrapped for @${CACHED_USER}` });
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

test("a /wrapped link opens the story and saves a card on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto(`/report/${CACHED_USER}/wrapped`);
  const story = page.getByTestId("wrapped");
  await expect(story).toBeVisible();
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
  expect(card.suggestedFilename()).toBe(`devpulse-wrapped-${CACHED_USER}.png`);
  const png = await readFile(await card.path());
  expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  expect(png.readUInt32BE(16)).toBe(1080);
  expect(png.readUInt32BE(20)).toBe(1920);

  // The poster behind the story links back to the report.
  await page.keyboard.press("Escape");
  await expect(page.getByRole("link", { name: "See the full report" })).toHaveAttribute("href", `/report/${CACHED_USER}`);
});

test("a profile without a calendar gets the quiet-year story", async ({ page }) => {
  await page.goto(`/report/${SECOND_USER}/wrapped`);
  const story = page.getByTestId("wrapped");
  const slide = story.getByTestId("wrapped-slide");
  await expect(slide).toHaveAttribute("data-slide", "intro");
  const seen: string[] = [];
  for (let step = 0; step < 12; step += 1) {
    const id = (await slide.getAttribute("data-slide")) as string;
    seen.push(id);
    if (id === "card") break;
    await page.keyboard.press("ArrowRight");
    await expect(slide).not.toHaveAttribute("data-slide", id);
  }
  expect(seen).not.toContain("total");
  expect(seen).not.toContain("streak");
  expect(seen).toContain("archetype");
  await expect(story.getByTestId("wrapped-card")).toContainText("The Quiet Year");
});

test("the landing page plays the sample Wrapped, and ⌘K plays it on a report", async ({ page, request }) => {
  await page.goto("/");
  const showcase = page.getByTestId("feature-bento");
  await showcase.getByRole("tab", { name: /Share/ }).click();
  await showcase.getByRole("button", { name: /Year in code/ }).click();
  const story = page.getByTestId("wrapped");
  await expect(story).toBeVisible();
  for (let step = 0; step < 12; step += 1) {
    if ((await story.getByTestId("wrapped-slide").getAttribute("data-slide")) === "card") break;
    await page.keyboard.press("ArrowRight");
  }
  await expect(story.getByRole("link", { name: "Download image" })).toHaveAttribute("href", "/api/wrapped/sample-card");
  const sample = await request.get("/api/wrapped/sample-card");
  expect(sample.headers()["content-type"]).toBe("image/png");

  await page.goto(`/report/${CACHED_USER}`);
  const palette = page.getByRole("dialog", { name: "Command palette" });
  // The shortcut only works once the page has hydrated.
  await expect(async () => {
    await page.keyboard.press("ControlOrMeta+k");
    await expect(palette).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await palette.getByLabel("Search commands").fill("wrapped");
  await palette.getByLabel("Search commands").press("Enter");
  await expect(page.getByTestId("wrapped")).toBeVisible();
});

test("Wrapped needs a stored report", async ({ page, request }) => {
  await page.goto(`/report/${UNCACHED_USER}/wrapped`);
  await expect(page).toHaveURL(new RegExp(`/report/${UNCACHED_USER}$`));
  expect((await request.get(`/api/wrapped/${UNCACHED_USER}/card`)).status()).toBe(404);
  expect((await request.get("/api/wrapped/not%20a%20user/card")).status()).toBe(400);
});
