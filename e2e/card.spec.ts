import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";
import { CACHED_USER, UNCACHED_USER } from "./config";

/** The developer trading card: the reveal, the PNG, the share page and the ways in. */

test.use({ reducedMotion: "reduce" });

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  return errors;
}

test("the report's card button shows the card with its rarity and a download", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto(`/report/${CACHED_USER}#showcase`);
  await page.getByTestId("card-button").click();
  const reveal = page.getByRole("dialog", { name: `Developer card for @${CACHED_USER}` });
  await expect(reveal).toBeVisible();
  // Reduced motion skips the pack and shows the card straight away.
  const card = reveal.getByTestId("dev-card").first();
  await expect(card.getByTestId("dev-card-score")).toHaveText(/^\d{1,3}$/);
  await expect(card.getByTestId("dev-card-rarity")).toHaveText(/Common|Uncommon|Rare|Epic|Legendary/);
  await expect(reveal.getByTestId("card-rarity-reason")).toContainText(/score/i);
  await expect(reveal.getByTestId("card-download")).toHaveAttribute("href", `/api/card/${CACHED_USER}`);

  // The card flips over to its stats back with the keyboard, and back again.
  const flip = reveal.getByRole("button", { name: /Press to flip it over/ });
  await flip.focus();
  await page.keyboard.press("Enter");
  await expect(flip).toHaveAttribute("aria-pressed", "true");
  await expect(reveal.getByTestId("dev-card-back")).toContainText("Original repos");
  await page.keyboard.press("Enter");
  await expect(flip).toHaveAttribute("aria-pressed", "false");

  await page.keyboard.press("Escape");
  await expect(reveal).toBeHidden();
  expect(errors).toEqual([]);
});

for (const width of [375, 1440]) {
  test(`the card Download control saves a PNG at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/report/${CACHED_USER}#showcase`);
    await page.getByTestId("card-button").click();
    const reveal = page.getByRole("dialog", { name: `Developer card for @${CACHED_USER}` });
    await expect(reveal.getByRole("link", { name: "Open image" })).toHaveAttribute("href", `/api/card/${CACHED_USER}`);
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      reveal.getByTestId("card-download").click(),
    ]);
    expect(download.suggestedFilename()).toBe(`devpulse-card-${CACHED_USER}.png`);
    const pngPath = testInfo.outputPath("developer-card.png");
    await download.saveAs(pngPath);
    const png = await readFile(pngPath);
    expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
    expect(png.readUInt32BE(16)).toBe(1080);
    expect(png.readUInt32BE(20)).toBe(1512);
  });
}

test("the card image is a PNG, and only for stored reports", async ({ request }) => {
  const card = await request.get(`/api/card/${CACHED_USER}`);
  expect(card.ok()).toBe(true);
  expect(card.headers()["content-type"]).toContain("image/png");

  const sample = await request.get("/api/card/sample");
  expect(sample.headers()["content-type"]).toContain("image/png");

  expect((await request.get(`/api/card/${UNCACHED_USER}`)).status()).toBe(404);
});

test("a card link opens the card and has a preview image", async ({ page, request }) => {
  await page.goto(`/report/${CACHED_USER}/card`);
  await expect(page.getByRole("dialog", { name: `Developer card for @${CACHED_USER}` })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("developer card");

  const preview = await request.get(`/report/${CACHED_USER}/card/opengraph-image`);
  expect(preview.headers()["content-type"]).toContain("image/png");
});

test("without a stored report the card page goes to the report", async ({ page }) => {
  await page.goto(`/report/${UNCACHED_USER}/card`);
  await expect(page).toHaveURL(new RegExp(`/report/${UNCACHED_USER}$`));
});

test("⌘K opens the card on a report", async ({ page }) => {
  await page.goto(`/report/${CACHED_USER}`);
  const palette = page.getByRole("dialog", { name: "Command palette" });
  // The shortcut only works once the page has hydrated.
  await expect(async () => {
    await page.keyboard.press("ControlOrMeta+k");
    await expect(palette).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await palette.getByLabel("Search commands").fill("dev card");
  await expect(palette.getByRole("option").first()).toContainText("Open the dev card");
  await palette.getByLabel("Search commands").press("Enter");
  await expect(page.getByRole("dialog", { name: `Developer card for @${CACHED_USER}` })).toBeVisible();
});

test("the landing page's card tile opens the sample card", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("feature-bento").getByRole("tab", { name: /Share/ }).click();
  await page.getByTestId("feature-bento").getByRole("button", { name: /Developer card/ }).click();
  await expect(page.getByRole("dialog", { name: /^Developer card for @/ })).toBeVisible();
  await expect(page.getByRole("dialog", { name: /^Developer card for @/ }).getByTestId("card-download")).toHaveAttribute("href", "/api/card/sample");
});
