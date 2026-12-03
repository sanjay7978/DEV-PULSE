import { expect, test } from "@playwright/test";
import { CACHED_USER } from "./config";

/** Origin story: the journey as a timeline, from the stored report (and the landing sample). */

test.use({ reducedMotion: "reduce" });

test("the story runs from the origin to today, with proof links into the report", async ({ page }) => {
  await page.goto(`/report/${CACHED_USER}/story`);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("origin story");
  const chapters = page.getByTestId("story-chapter");
  await expect(chapters.first()).toHaveAttribute("data-kind", "origin");
  await expect(chapters.last()).toHaveAttribute("data-kind", "today");
  // Reduced motion: every chapter is visible without scrolling into view.
  for (const chapter of await chapters.all()) await expect(chapter).toBeVisible();
  const dates = await page.locator("[data-testid=story-chapter] time").evaluateAll((items) => items.map((item) => item.getAttribute("datetime")));
  expect(dates.slice(0, -1)).toEqual([...dates.slice(0, -1)].sort());
  const proof = page.getByTestId("story-proof").first();
  await expect(proof).toHaveAttribute("href", new RegExp(`^/report/${CACHED_USER}#proof=`));
  await expect(page.getByTestId("story-ending")).toBeVisible();
});

test("an unknown user goes to the report page, and the poster renders", async ({ page, request }) => {
  await page.goto("/report/not-in-cache/story");
  await expect(page).toHaveURL(/\/report\/not-in-cache$/);
  const image = await request.get(`/report/${CACHED_USER}/story/opengraph-image`);
  expect(image.status()).toBe(200);
  expect(image.headers()["content-type"]).toContain("image/png");
});

test("the showcase link and ⌘K lead to the story", async ({ page }) => {
  await page.goto(`/report/${CACHED_USER}#showcase`);
  await expect(page.getByTestId("story-button")).toHaveAttribute("href", `/report/${CACHED_USER}/story`);
  const palette = page.getByRole("dialog", { name: "Command palette" });
  await expect(async () => {
    await page.keyboard.press("ControlOrMeta+k");
    await expect(palette).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await palette.getByLabel("Search commands").fill("origin story");
  await palette.getByLabel("Search commands").press("Enter");
  await expect(page).toHaveURL(new RegExp(`/report/${CACHED_USER}/story$`));
});

test("the landing's Year in code leads from the sample Wrapped to the sample story", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("feature-bento").getByRole("tab", { name: /Share/ }).click();
  await page.getByTestId("feature-bento").getByRole("button", { name: /Year in code/ }).click();
  const wrapped = page.getByTestId("wrapped");
  await expect(wrapped).toBeVisible();
  for (let step = 0; step < 12; step += 1) {
    if ((await wrapped.getByTestId("wrapped-slide").getAttribute("data-slide")) === "card") break;
    await page.keyboard.press("ArrowRight");
  }
  await wrapped.getByRole("link", { name: "See every year" }).click();
  await expect(page).toHaveURL(/\/story\/sample$/);
  await expect(page.getByTestId("story-chapter").first()).toHaveAttribute("data-kind", "origin");
  await expect(page.getByTestId("story-proof")).toHaveCount(0);
});

test("the story page's This year / All years toggle opens the Wrapped story", async ({ page }) => {
  await page.goto(`/report/${CACHED_USER}/story`);
  const toggle = page.getByRole("radiogroup", { name: "Year in code view" });
  await expect(toggle.getByRole("radio", { name: "All years" })).toHaveAttribute("aria-checked", "true");
  await toggle.getByRole("radio", { name: "This year" }).click();
  await expect(page.getByTestId("wrapped")).toBeVisible();
});
