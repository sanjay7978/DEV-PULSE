import { expect, test } from "@playwright/test";
import { CACHED_USER, SECOND_USER, STORAGE_STATE } from "./config";

/** Battle mode (Compare's Battle toggle, plus the public /versus/[a]/[b] page): two stored reports, six rounds, a winner, and a shareable poster. */

const BATTLE = `/versus/${CACHED_USER}/${SECOND_USER}`;

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("the battle shows every round and the winner at once", async ({ page }) => {
    await page.goto(BATTLE);
    const arena = page.getByTestId("arena");
    await expect(arena).toHaveAttribute("data-finished", "true");
    await expect(arena.getByTestId("round-row")).toHaveCount(6);
    await expect(arena.locator('[data-testid=round-row][data-played="true"]')).toHaveCount(6);
    await expect(page.getByTestId("versus-final")).toBeVisible();
    await expect(page.getByTestId("versus-winner")).not.toBeEmpty();
    // Nothing to skip or replay without motion.
    await expect(page.getByTestId("versus-skip")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Swap sides" })).toHaveAttribute("href", `/versus/${SECOND_USER}/${CACHED_USER}`);
  });
});

test("the battle plays out, and Skip jumps to the result", async ({ page }) => {
  await page.goto(BATTLE);
  const arena = page.getByTestId("arena");
  await expect(arena).toHaveAttribute("data-finished", "false");
  await page.getByTestId("versus-skip").click();
  await expect(arena).toHaveAttribute("data-finished", "true");
  await expect(page.getByTestId("versus-final")).toBeVisible();
  await expect(page.getByTestId("versus-replay")).toBeVisible();
});

test("bad battles: the same developer twice is a 404, a missing report goes to Compare's battle mode, mixed case is canonicalised", async ({ page, request }) => {
  expect((await request.get(`/versus/${CACHED_USER}/${CACHED_USER.toUpperCase()}`)).status()).toBe(404);
  const missing = await request.get(`/versus/${CACHED_USER}/not-in-cache`, { maxRedirects: 0 });
  expect(missing.status()).toBe(307);
  expect(missing.headers().location).toContain(`/compare?mode=battle&a=${CACHED_USER}&b=not-in-cache`);
  await page.goto(`/versus/${CACHED_USER.toUpperCase()}/${SECOND_USER}`);
  await expect(page).toHaveURL(new RegExp(`${BATTLE}$`));
});

test("shared links get a poster", async ({ request }) => {
  const image = await request.get(`${BATTLE}/opengraph-image`);
  expect(image.status()).toBe(200);
  expect(image.headers()["content-type"]).toContain("image/png");
});

test.describe("signed in", () => {
  test.use({ storageState: STORAGE_STATE, reducedMotion: "reduce" });

  test("Compare's battle mode analyses both developers and shares a public result", async ({ page, context, browser }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/compare?mode=battle");
    await expect(page.getByTestId("compare-mode").getByRole("radio", { name: "Battle" })).toHaveAttribute("aria-checked", "true");
    await page.getByLabel("Developer A").fill(CACHED_USER);
    await page.getByLabel("Developer B").fill(SECOND_USER);
    await page.getByRole("button", { name: "Fight" }).click();
    const arena = page.getByTestId("arena");
    await expect(arena.getByTestId("round-row")).toHaveCount(6);
    await expect(arena).toHaveAttribute("data-finished", "true");
    await expect(page.getByTestId("versus-final")).toBeVisible();
    await expect(page).toHaveURL(/\/compare\?.*mode=battle/);
    await expect(page.getByRole("link", { name: "Swap sides" })).toHaveAttribute("href", `/versus/${SECOND_USER}/${CACHED_USER}`);
    await page.getByRole("button", { name: "Copy battle link" }).press("Enter");
    await expect(async () => {
      expect(new URL(await page.evaluate(() => navigator.clipboard.readText())).pathname).toBe(BATTLE);
    }).toPass();
    const copiedUrl = await page.evaluate(() => navigator.clipboard.readText());
    const recipient = await browser.newPage({ storageState: { cookies: [], origins: [] }, viewport: { width: 375, height: 900 }, reducedMotion: "reduce" });
    try {
      expect((await recipient.goto(copiedUrl))?.status()).toBe(200);
      await expect(recipient.getByTestId("versus-winner")).not.toBeEmpty();
    } finally {
      await recipient.close();
    }
  });

  test("the Side by side / Battle toggle switches the result, and old /versus links redirect", async ({ page }) => {
    await page.goto(`/compare?a=${CACHED_USER}&b=${SECOND_USER}`);
    await page.getByTestId("battle-button").click();
    await expect(page.getByTestId("arena")).toBeVisible();
    await expect(page).toHaveURL(/mode=battle/);
    await page.getByTestId("compare-mode").getByRole("radio", { name: "Side by side" }).click();
    await expect(page.getByTestId("arena")).toHaveCount(0);

    await page.goto(`/versus?a=${CACHED_USER}&b=${SECOND_USER}`);
    await expect(page).toHaveURL((url) => url.pathname === "/compare" && url.searchParams.get("mode") === "battle" && url.searchParams.get("a") === CACHED_USER && url.searchParams.get("b") === SECOND_USER);
    await expect(page.getByTestId("arena")).toBeVisible();
  });

  test("the report hero and the battle page lead to Compare's battle mode, and so does ⌘K", async ({ page }) => {
    await page.goto(`/report/${CACHED_USER}`);
    await expect(page.getByTestId("challenge-button")).toHaveAttribute("href", `/compare?mode=battle&a=${CACHED_USER}`);

    await page.goto(BATTLE);
    await expect(page.getByRole("link", { name: "Side by side" })).toHaveAttribute("href", `/compare?a=${CACHED_USER}&b=${SECOND_USER}`);

    await page.goto(`/report/${CACHED_USER}`);
    const palette = page.getByRole("dialog", { name: "Command palette" });
    await expect(async () => {
      await page.keyboard.press("ControlOrMeta+k");
      await expect(palette).toBeVisible({ timeout: 1_000 });
    }).toPass();
    await palette.getByLabel("Search commands").fill("compare");
    await palette.getByLabel("Search commands").press("Enter");
    await expect(page).toHaveURL(/\/compare/);
  });
});
