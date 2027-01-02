import { expect, test } from "@playwright/test";
import { CACHED_USER, SECOND_USER } from "./config";

/** Year in code: the last 12 months, then every year as a timeline, from the stored report (and the landing sample). */

test.use({ reducedMotion: "reduce" });

test("the page opens on the last 12 months, then runs from the origin to today with proof links", async ({ page }) => {
  await page.goto(`/report/${CACHED_USER}/story`);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("'s year in code");
  const year = page.getByTestId("last-year");
  await expect(year).toContainText("Contributions");
  await expect(year.getByRole("link", { name: "Download image" })).toHaveAttribute("href", `/api/wrapped/${CACHED_USER}/card`);
  // One view: nothing to switch between.
  await expect(page.getByRole("radiogroup")).toHaveCount(0);
  const chapters = page.getByTestId("story-chapter");
  await expect(chapters.first()).toHaveAttribute("data-kind", "origin");
  await expect(chapters.last()).toHaveAttribute("data-kind", "today");
  // Reduced motion: every chapter is visible without scrolling into view.
  for (const chapter of await chapters.all()) await expect(chapter).toBeVisible();
  // Dated from commits; the one the history couldn't date says when its project started instead.
  const testing = page.locator('[data-kind="first-tests"]');
  await expect(testing).toHaveAttribute("data-date-kind", "day");
  const undated = page.locator('[data-date-kind="undated"]');
  await expect(undated).toHaveCount(1);
  await expect(undated).toContainText("In a project started Jun 10, 2026");
  await expect(undated.getByRole("heading")).toHaveText("Gemini in bakery-ai-agent");
  await expect(page.locator('[data-kind="peak-month"] time')).toHaveAttribute("datetime", /^\d{4}-\d{2}$/);
  const dates = await page.locator("[data-testid=story-chapter] time").evaluateAll((items) => items.map((item) => item.getAttribute("datetime")));
  expect(dates.slice(0, -1)).toEqual([...dates.slice(0, -1)].sort());
  const proof = page.getByTestId("story-proof").first();
  await expect(proof).toHaveAttribute("href", new RegExp(`^/report/${CACHED_USER}#proof=`));
  await expect(page.getByTestId("story-ending")).toBeVisible();
});

test("milestones show their commit as plain text, and every project has a place", async ({ page }) => {
  await page.goto(`/report/${CACHED_USER}/story`);
  const testing = page.locator('[data-kind="first-tests"]').getByTestId("commit-moment");
  await expect(testing.getByTestId("commit-message")).toContainText('<img src=x onerror="document.title=1"> first tests');
  await expect(testing.locator("img")).toHaveCount(0);
  await expect(testing.getByTestId("proof-snippet")).toHaveCount(0);
  await expect(testing.getByRole("link")).toHaveAttribute("href", /^https:\/\/github\.com\/[^/]+\/[^/]+\/commit\/[0-9a-f]{40}$/);
  const code = page.locator('[data-kind="first-tech"]').getByTestId("proof-snippet").first();
  await expect(code.locator("tr")).toHaveCount(3);
  await expect(code.getByRole("link")).toHaveAttribute("href", /\/blob\/[0-9a-f]{40}\/package\.json#L5-L6$/);
  // The milestone the history couldn't date names no commit.
  await expect(page.locator('[data-date-kind="undated"]').getByTestId("commit-moment")).toHaveCount(0);

  const counted = Number(await page.getByTestId("story-hero").locator("dd span").first().textContent());
  const named = await page.locator('[data-testid="story-chapter"] a[href^="https://github.com/"], [data-testid="story-projects"] a').evaluateAll((links) => links.map((link) => (link as HTMLAnchorElement).pathname.split("/")[2]));
  expect(new Set(named).size).toBe(counted);
  await expect(page.getByTestId("story-count")).toContainText(`${counted} of `);
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("the code and the projects are in the page", async ({ page }) => {
    await page.goto("/story/sample");
    await expect(page.getByTestId("proof-snippet").first()).toBeVisible();
    await expect(page.getByTestId("proof-snippet").filter({ hasText: '"@playwright/test": "^1.64.1"' })).toBeVisible();
    await expect(page.getByTestId("story-projects").first()).toBeVisible();
  });
});

test.describe("with motion", () => {
  test.use({ reducedMotion: "no-preference" });
  test("code types in once it scrolls into view, and ends complete", async ({ page }) => {
    await page.goto("/story/sample");
    const block = page.locator(".commit-code").last();
    await expect(block).toHaveAttribute("data-reveal", "hidden");
    await block.scrollIntoViewIfNeeded();
    await page.mouse.wheel(0, 300);
    await expect(block).toHaveAttribute("data-reveal", "shown");
    await expect.poll(() => block.evaluate((element) => element.getAnimations({ subtree: true }).every((animation) => animation.playState === "finished"))).toBe(true);
    await expect(block.locator(".code-line").last()).toHaveCSS("clip-path", "none");
  });
});

test("an unknown user goes to the report page, and the poster renders", async ({ page, request }) => {
  await page.goto("/report/not-in-cache/story");
  await expect(page).toHaveURL(/\/report\/not-in-cache$/);
  const image = await request.get(`/report/${CACHED_USER}/story/opengraph-image`);
  expect(image.status()).toBe(200);
  expect(image.headers()["content-type"]).toContain("image/png");
});

test("the showcase, ⌘K and the developer card lead to the page", async ({ page }) => {
  await page.goto(`/report/${CACHED_USER}#showcase`);
  await expect(page.getByTestId("year-button")).toHaveAttribute("href", `/report/${CACHED_USER}/story`);
  const palette = page.getByRole("dialog", { name: "Command palette" });
  await expect(async () => {
    await page.keyboard.press("ControlOrMeta+k");
    await expect(palette).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await palette.getByLabel("Search commands").fill("wrapped");
  await palette.getByLabel("Search commands").press("Enter");
  await expect(page).toHaveURL(new RegExp(`/report/${CACHED_USER}/story$`));

  // The card's own share page has the link too.
  await page.goto(`/report/${CACHED_USER}/card`);
  await expect(page.getByTestId("card-reveal").getByRole("link", { name: "Year in code" })).toHaveAttribute("href", `/report/${CACHED_USER}/story`);
});

test("the landing's Year in code opens the sample page, whose slides lead to the timeline", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("feature-bento").getByRole("tab", { name: /Share/ }).click();
  await page.getByTestId("feature-bento").getByRole("button", { name: /Year in code/ }).click();
  await expect(page).toHaveURL(/\/story\/sample$/);
  await expect(page.getByTestId("story-chapter").first()).toHaveAttribute("data-kind", "origin");
  await expect(page.getByTestId("story-proof")).toHaveCount(0);

  await page.getByTestId("wrapped-button").click();
  const slides = page.getByTestId("wrapped");
  await expect(slides).toBeVisible();
  for (let step = 0; step < 12; step += 1) {
    if ((await slides.getByTestId("wrapped-slide").getAttribute("data-slide")) === "card") break;
    await page.keyboard.press("ArrowRight");
  }
  await slides.getByRole("button", { name: "See how it started" }).click();
  await expect(slides).toBeHidden();
  await expect(page.getByRole("heading", { name: "How it started" })).toBeInViewport();
});

test("without commit dates, the page still opens and says so instead of guessing", async ({ page }) => {
  // No seeded dates, and the test server can't reach GitHub.
  await page.goto(`/report/${SECOND_USER}/story`);
  await expect(page.getByTestId("story-ending")).toBeVisible();
  await expect(page.locator('[data-kind="first-tech"]').first()).toContainText("In a project started");
  await expect(page.locator('[data-kind="first-tech"][data-date-kind="day"]')).toHaveCount(0);
});
