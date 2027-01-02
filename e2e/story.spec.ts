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

for (const [width, height] of [[1280, 800], [390, 844]]) {
  test(`at ${width}px the year marker never covers text, and links are big enough to hit`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto(`/report/${CACHED_USER}/story`);
    const covered = await page.evaluate(async () => {
      const found = new Set<string>();
      // The text itself, line by line, not the boxes around it. The scene passes in front of the marker, so it can't be covered.
      const walker = document.createTreeWalker(document.querySelector("[data-testid=story-timeline]")!, NodeFilter.SHOW_TEXT);
      const texts: Range[] = [];
      while (walker.nextNode()) {
        if (!walker.currentNode.textContent?.trim() || walker.currentNode.parentElement!.closest("[data-testid=story-year], [data-size=scene], .sr-only, nav")) continue;
        const range = document.createRange();
        range.selectNodeContents(walker.currentNode);
        texts.push(range);
      }
      const end = document.querySelector("[data-testid=story-ending]")!.getBoundingClientRect().top + scrollY;
      for (let y = 0; y < end; y += 60) {
        window.scrollTo({ top: y, behavior: "instant" });
        await new Promise(requestAnimationFrame);
        for (const pill of document.querySelectorAll<HTMLElement>("[data-testid=story-year]")) {
          const a = pill.getBoundingClientRect();
          for (const text of texts) {
            if ([...text.getClientRects()].some((b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)) found.add(`${pill.textContent} over ${text.toString().slice(0, 40)}`);
          }
        }
      }
      return [...found];
    });
    expect(covered).toEqual([]);

    const links = await page.locator("[data-testid=story-timeline] :is([data-testid=story-chapter], [data-testid=story-projects]) :is(a, button)").evaluateAll((items) => items.map((item) => ({ name: item.textContent?.trim().slice(0, 30), width: item.getBoundingClientRect().width, height: item.getBoundingClientRect().height })));
    expect(links.filter((link) => link.height < 24 || link.width < 24)).toEqual([]);
    const proof = await page.getByTestId("story-proof").first().boundingBox();
    expect(proof!.height).toBeGreaterThanOrEqual(width < 768 ? 44 : 24);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
}

test("the biggest build is one scene with its real commit count", async ({ page }) => {
  await page.goto(`/report/${CACHED_USER}/story`);
  const scene = page.locator('[data-size="scene"]');
  await expect(scene).toHaveCount(1);
  const field = await scene.getByTestId("commit-field").getByRole("img").getAttribute("aria-label");
  const count = scene.getByTestId("commit-count");
  await expect(count.locator("[data-count]")).toHaveText(field!.split(" ")[0]);
});

test("Then vs now shows real lines from both ends, each pinned to a commit", async ({ page }) => {
  await page.goto(`/report/${CACHED_USER}/story`);
  const section = page.getByTestId("then-now");
  await expect(section).toContainText("as it stood on Jan 5, 2026");
  await expect(section).toContainText("as it stood on Sep 20, 2026");
  await expect(section).toContainText("function first(items)");
  for (const link of await section.getByRole("link").all()) await expect(link).toHaveAttribute("href", /\/blob\/[0-9a-f]{40}\/src\/(first|latest)\.js#L10/);
});

test("the sample has no good pair, so Then vs now is left out", async ({ page }) => {
  await page.goto("/story/sample");
  await expect(page.getByTestId("story-ending")).toBeVisible();
  await expect(page.getByTestId("then-now")).toHaveCount(0);
});

test("the ending is a card to flip, share, download and replay", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.addInitScript(() => Object.defineProperty(navigator, "share", { value: undefined, configurable: true }));
  await page.goto(`/report/${CACHED_USER}/story`);
  const ending = page.getByTestId("story-ending");
  const card = ending.getByRole("button", { name: /archetype card/ });
  await card.focus();
  await page.keyboard.press("Enter");
  await expect(card).toHaveAttribute("aria-pressed", "true");

  await ending.getByRole("button", { name: "Share" }).click();
  await expect(page.getByText("Link copied")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(new RegExp(`/report/${CACHED_USER}/story$`, "i"));

  await expect(ending.getByRole("link", { name: "Download" })).toHaveAttribute("href", `/api/wrapped/${CACHED_USER.toLowerCase()}/card`);
  await expect(ending.getByRole("link", { name: "Full report" })).toHaveAttribute("href", `/report/${CACHED_USER.toLowerCase()}`);
  await ending.getByRole("button", { name: "Replay" }).click();
  await expect(page.getByRole("dialog", { name: /Year in code for/ })).toBeVisible();
  await page.keyboard.press("Escape");

  await ending.getByRole("link", { name: "Make yours" }).click();
  await expect(page.getByRole("textbox", { name: "GitHub username" })).toBeFocused();
});

test("without a calendar the ending claims no archetype", async ({ page }) => {
  await page.goto(`/report/${SECOND_USER}/story`);
  const ending = page.getByTestId("story-ending");
  await expect(ending.getByRole("link", { name: "Make yours" })).toBeVisible();
  await expect(ending.getByTestId("archetype-card")).toHaveCount(0);
  await expect(ending.getByRole("button", { name: "Replay" })).toHaveCount(0);
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("the code and the projects are in the page", async ({ page }) => {
    await page.goto("/story/sample");
    await expect(page.getByTestId("proof-snippet").first()).toBeVisible();
    await expect(page.getByTestId("proof-snippet").filter({ hasText: '"@playwright/test": "^1.64.1"' })).toBeVisible();
    await expect(page.getByTestId("story-projects").first()).toBeVisible();
    await expect(page.getByTestId("archetype-card")).toBeVisible();
    await expect(page.getByTestId("commit-count").locator("[data-count]")).toHaveText(/^[1-9][\d,]*$/);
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

test.describe("with motion, the commit count", () => {
  test.use({ reducedMotion: "no-preference" });
  test("counts up once and ends on the real number", async ({ page }) => {
    await page.goto("/story/sample");
    const count = page.getByTestId("commit-count");
    const real = (await count.locator(".sr-only").textContent())!;
    await count.evaluate((element) => {
      const seen: string[] = ((window as unknown as { seen: string[] }).seen = []);
      new MutationObserver(() => seen.push(element.querySelector("[data-count]")!.textContent!)).observe(element, { subtree: true, characterData: true, childList: true });
    });
    await count.scrollIntoViewIfNeeded();
    await expect.poll(() => page.evaluate(() => (window as unknown as { seen: string[] }).seen.length)).toBeGreaterThan(5);
    await expect(count.locator("[data-count]")).toHaveText(real);
    // What a screen reader hears never changed.
    await expect(count.locator(".sr-only")).toHaveText(real);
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

test.describe("the calendar settles into the timeline", () => {
  test.describe("with motion", () => {
    test.use({ reducedMotion: "no-preference" });
    test("the hero is whole at the top, lifts off on scroll, and each strip settles and lights up", async ({ page }) => {
      await page.goto("/story/sample");
      const flocks = page.locator(".day-flock");
      const opacities = () => flocks.evaluateAll((all) => all.map((item) => Number(getComputedStyle(item).opacity)));
      expect((await opacities()).every((value) => value === 1)).toBe(true);
      await page.getByTestId("year-heatmap").evaluate((element) => window.scrollTo({ top: element.getBoundingClientRect().top + window.scrollY + 40, behavior: "instant" }));
      await expect.poll(async () => Math.max(...(await opacities()))).toBeLessThan(0.1);
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      await expect.poll(async () => Math.min(...(await opacities()))).toBe(1);

      const strip = page.getByTestId("day-strip").last();
      await expect(strip).toHaveAttribute("data-state", "waiting");
      await strip.scrollIntoViewIfNeeded();
      await page.mouse.wheel(0, 300);
      await expect(strip).toHaveAttribute("data-state", "settling");
      await expect.poll(() => strip.evaluate((element) => element.getAnimations({ subtree: true }).every((animation) => animation.playState === "finished"))).toBe(true);
      await expect(strip.locator("[data-covered]").first()).toHaveCSS("opacity", "1");
    });
  });

  test("under reduced motion nothing moves and everything shows", async ({ page }) => {
    await page.goto("/story/sample");
    await page.getByTestId("day-strip").last().scrollIntoViewIfNeeded();
    expect(await page.locator(".day-flock, .day-square, .day-lit").evaluateAll((all) => all.every((item) => getComputedStyle(item).opacity === "1" && getComputedStyle(item).animationName === "none"))).toBe(true);
    await expect(page.locator(".day-strip[data-state]")).toHaveCount(0);
  });

  test("a strip stays beside its own chapter", async ({ page }) => {
    for (const width of [1280, 768, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/story/sample");
      expect(await page.getByTestId("day-strip").evaluateAll((all) => all.every((item) => item.getBoundingClientRect().bottom <= item.closest("li")!.getBoundingClientRect().bottom + 1))).toBe(true);
    }
  });

  test.describe("without JavaScript", () => {
    test.use({ javaScriptEnabled: false });
    test("the strips are in the page", async ({ page }) => {
      await page.goto("/story/sample");
      await expect(page.locator("[data-covered]").first()).toBeVisible();
    });
  });
});
