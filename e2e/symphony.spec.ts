import { expect, test } from "@playwright/test";
import { CACHED_USER, SECOND_USER } from "./config";

/** Code symphony: the calendar as music. The seeded report has a calendar; the second profile has none. */

test.use({ launchOptions: { args: ["--autoplay-policy=no-user-gesture-required"] } });

test("the hero button opens the player with the grid and the legend, and it plays", async ({ page }) => {
  await page.goto(`/report/${CACHED_USER}#showcase`);
  await page.getByTestId("symphony-button").click();
  const player = page.getByRole("dialog", { name: /year, as music/ });
  await expect(player).toBeVisible();
  await expect(player.getByTestId("symphony-meta")).toContainText("bpm");
  await expect(player.getByTestId("symphony-grid").locator("rect[fill]")).not.toHaveCount(0);
  await expect(player.getByTestId("symphony-legend")).toContainText("one per day you contributed");

  await player.getByTestId("symphony-play").click();
  await expect(player.getByRole("button", { name: "Pause" })).toBeVisible();
  await expect.poll(async () => Number(await player.getByTestId("symphony-grid").getAttribute("data-playhead")), { timeout: 10_000 }).toBeGreaterThan(0);
  await player.getByRole("button", { name: "Pause" }).click();
  await expect(player.getByRole("button", { name: "Play", exact: true })).toBeVisible();

  // Layers switch off and on.
  const drums = player.getByRole("button", { name: "Drums" });
  await drums.click();
  await expect(drums).toHaveAttribute("aria-pressed", "false");

  await page.keyboard.press("Escape");
  await expect(player).toBeHidden();
});

test("Download renders a WAV file", async ({ page }) => {
  await page.goto(`/report/${CACHED_USER}/symphony`);
  const player = page.getByTestId("symphony-player");
  await expect(player).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent("download", { timeout: 60_000 }), player.getByTestId("symphony-download").click()]);
  expect(download.suggestedFilename()).toBe(`devpulse-symphony-${CACHED_USER}.wav`);
});

test("the share page opens the player and has a poster", async ({ page, request }) => {
  await page.goto(`/report/${CACHED_USER}/symphony`);
  await expect(page.getByTestId("symphony-player")).toBeVisible();
  const image = await request.get(`/report/${CACHED_USER}/symphony/opengraph-image`);
  expect(image.status()).toBe(200);
  expect(image.headers()["content-type"]).toContain("image/png");
});

test("a profile without a calendar explains there's nothing to play", async ({ page }) => {
  await page.goto(`/report/${SECOND_USER}/symphony`);
  const player = page.getByTestId("symphony-player");
  await expect(player.getByTestId("symphony-empty")).toBeVisible();
  await expect(player.getByTestId("symphony-play")).toHaveCount(0);
});

test("⌘K and the landing bento open it on the sample", async ({ page }) => {
  await page.goto(`/report/${CACHED_USER}`);
  const palette = page.getByRole("dialog", { name: "Command palette" });
  await expect(async () => {
    await page.keyboard.press("ControlOrMeta+k");
    await expect(palette).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await palette.getByLabel("Search commands").fill("symphony");
  await palette.getByLabel("Search commands").press("Enter");
  await expect(page.getByTestId("symphony-player")).toBeVisible();

  await page.goto("/");
  await page.getByTestId("feature-bento").getByRole("tab", { name: /Share/ }).click();
  await page.getByTestId("feature-bento").getByRole("button", { name: /Code symphony/ }).click();
  await expect(page.getByTestId("symphony-player")).toBeVisible();
});
