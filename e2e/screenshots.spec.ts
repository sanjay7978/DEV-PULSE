import { expect, type Page, test } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { CACHED_USER, RESUME_TEXT_FIXTURE, SECOND_USER, STORAGE_STATE } from "./config";

/**
 * Regenerates the README screenshots in docs/screenshots. Skipped in normal
 * runs; use `npm run screenshots` (after `npm run build`).
 */
test.skip(!process.env.SCREENSHOTS, "set SCREENSHOTS=1 to regenerate README screenshots");

const DIR = "docs/screenshots";
test.use({ viewport: { width: 1360, height: 860 }, deviceScaleFactor: 2 });

async function settle(page: Page) {
  // Let fonts, the lazy radar chart, and entry transitions finish; drop focus rings.
  await page.evaluate(() => document.fonts.ready);
  // Long enough for the score to finish counting up.
  await page.waitForTimeout(1_400);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
}

/** Screenshot of an element plus padding, taken without scrolling it under the sticky header. */
async function shootPadded(page: Page, selector: ReturnType<Page["locator"]>, path: string, padding = 24) {
  // Scroll the element well clear of the sticky header first.
  await selector.evaluate((element) => window.scrollBy(0, element.getBoundingClientRect().top - 160));
  const box = await selector.boundingBox();
  if (!box) throw new Error(`No bounding box for ${path}`);
  await page.screenshot({
    path,
    clip: { x: box.x - padding, y: box.y - padding, width: box.width + padding * 2, height: box.height + padding * 2 },
  });
}

test.describe("public", () => {
  test("landing", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/");
    await settle(page);
    await page.screenshot({ path: `${DIR}/landing.png` });
  });

  test("share page, dark theme", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto(`/report/${CACHED_USER}`);
    await expect(page.getByRole("meter", { name: "Developer Intelligence Score" })).toBeVisible();
    await settle(page);
    await page.screenshot({ path: `${DIR}/report-dark.png` });
  });

  test("progress and next steps", async ({ page }) => {
    await page.setViewportSize({ width: 1360, height: 1400 });
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto(`/report/${CACHED_USER}`);
    await settle(page);
    await expect(page.getByTestId("score-timeline-headline")).toBeVisible();
    const card = page.getByRole("heading", { name: "Progress and next steps" }).locator("..");
    await shootPadded(page, card, `${DIR}/progress.png`, 0);
  });

  test("projects tab", async ({ page }) => {
    await page.setViewportSize({ width: 1360, height: 1300 });
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto(`/report/${CACHED_USER}#projects`);
    const grid = page.getByTestId("projects-grid");
    await expect(grid).toBeVisible();
    await grid.scrollIntoViewIfNeeded();
    await settle(page);
    await shootPadded(page, page.getByRole("tabpanel", { name: "Projects" }).getByTestId("projects-grid").locator("../.."), `${DIR}/projects.png`, 0);
  });

  test("code constellation", async ({ page }) => {
    await page.setViewportSize({ width: 1360, height: 1100 });
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto(`/report/${CACHED_USER}`);
    const sky = page.getByTestId("constellation");
    await expect(sky).toBeVisible();
    await sky.scrollIntoViewIfNeeded();
    // Let the intro finish, then pin the biggest star's panel.
    await page.waitForTimeout(4_000);
    await settle(page);
    await sky.getByRole("button", { name: /^kernel-log-root-cause-analyzer/ }).focus();
    await page.keyboard.press("Enter");
    await page.mouse.move(0, 0);
    await page.waitForTimeout(800);
    await shootPadded(page, sky, `${DIR}/constellation.png`, 0);
  });

  test("code constellation, fullscreen with a constellation lit", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto(`/report/${CACHED_USER}`);
    const sky = page.getByTestId("constellation");
    await sky.getByRole("button", { name: /Explore/ }).click();
    const dialog = page.getByRole("dialog", { name: /sky, fullscreen/ });
    await page.waitForTimeout(3_500);
    await dialog.getByRole("button", { name: /^React \d+/ }).click();
    await page.mouse.move(0, 0);
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${DIR}/constellation-fullscreen.png` });
  });

  test("show me the code", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto(`/report/${CACHED_USER}#proof=kernel-log-root-cause-analyzer:tests`);
    const drawer = page.getByRole("dialog", { name: /Automated tests in/ });
    await expect(drawer.getByTestId("proof-explanation-text")).toBeVisible();
    await settle(page);
    await page.screenshot({ path: `${DIR}/proof.png` });
  });

  test("wrapped", async ({ page, request }) => {
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    await page.goto(`/report/${CACHED_USER}/wrapped`);
    const slide = page.getByTestId("wrapped-slide");
    for (let step = 0; step < 12 && (await slide.getAttribute("data-slide")) !== "streak"; step += 1) await page.keyboard.press("ArrowRight");
    await expect(slide).toHaveAttribute("data-slide", "streak");
    await settle(page);
    await page.screenshot({ path: `${DIR}/wrapped.png` });

    const card = await request.get("/api/wrapped/sample-card");
    expect(card.ok()).toBe(true);
    writeFileSync(`${DIR}/wrapped-card.png`, await card.body());
  });

  test("developer card", async ({ page, request }) => {
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    await page.goto(`/report/${CACHED_USER}/card`);
    const reveal = page.getByRole("dialog", { name: `Developer card for @${CACHED_USER}` });
    await expect(reveal.getByTestId("dev-card").first()).toBeVisible();
    await settle(page);
    await page.screenshot({ path: `${DIR}/dev-card.png` });

    const image = await request.get(`/api/card/${CACHED_USER}`);
    expect(image.ok()).toBe(true);
    writeFileSync(`${DIR}/dev-card-image.png`, await image.body());
  });

  test("achievements", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    await page.goto(`/report/${CACHED_USER}#achievements`);
    const panel = page.getByTestId("achievements");
    await expect(panel.getByTestId("achievement").first()).toBeVisible();
    await panel.scrollIntoViewIfNeeded();
    await page.evaluate(() => {
      const element = document.querySelector('[data-testid="achievements"]');
      element?.scrollIntoView({ block: "start" });
      window.scrollBy(0, -150);
    });
    await settle(page);
    await page.screenshot({ path: `${DIR}/achievements.png` });
  });

  test("readme cards", async ({ page, request }) => {
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    await page.goto(`/report/${CACHED_USER}`);
    await page.getByTestId("share-menu").click();
    await page.getByRole("menuitem", { name: /README cards/ }).click();
    const dialog = page.getByRole("dialog", { name: "Show it on your GitHub profile" });
    await expect.poll(() => dialog.locator("[data-testid=readme-card] img").evaluateAll((items) => items.every((image) => (image as HTMLImageElement).naturalWidth > 0))).toBe(true);
    await settle(page);
    await page.screenshot({ path: `${DIR}/readme-cards.png` });
    // The cards themselves, for the README.
    for (const kind of ["stats", "streak", "skills", "badges"]) {
      const svg = await (await request.get(`/api/readme/${CACHED_USER}/${kind}.svg?theme=dark`)).text();
      writeFileSync(`${DIR}/readme-${kind}.svg`, svg);
    }
  });

  test("versus", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    await page.goto(`/versus/${CACHED_USER}/${SECOND_USER}`);
    await expect(page.getByTestId("versus-final")).toBeVisible();
    await settle(page);
    await page.screenshot({ path: `${DIR}/versus.png` });
  });

  test("code symphony", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    await page.goto(`/report/${CACHED_USER}/symphony`);
    await expect(page.getByTestId("symphony-player")).toBeVisible();
    await settle(page);
    await page.screenshot({ path: `${DIR}/symphony.png` });
  });

  test("origin story", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    await page.goto(`/report/${CACHED_USER}/story`);
    await page.evaluate(() => window.scrollTo(0, 420));
    await settle(page);
    await page.screenshot({ path: `${DIR}/story.png` });
  });

  test("roast or toast", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    await page.goto(`/report/${CACHED_USER}#showcase`);
    await page.getByTestId("roast-button").click();
    const dialog = page.getByTestId("roast-dialog");
    await expect(dialog.getByTestId("roast-receipt")).toBeVisible();
    await settle(page);
    await page.screenshot({ path: `${DIR}/roast.png` });
  });

  test("repo x-ray", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    await page.goto(`/report/${CACHED_USER}#xray=bakery-ai-agent`);
    const view = page.getByTestId("xray-view");
    await expect(view.getByTestId("xray-box")).toHaveCount(4);
    await view.locator('[data-layer="ai"]').click();
    await expect(view.getByTestId("xray-panel")).toBeVisible();
    await settle(page);
    await page.screenshot({ path: `${DIR}/xray.png` });
  });

  test("badges", async ({ page, request }) => {
    const svgs = await Promise.all(
      ["?style=card", "?style=card&theme=dark", ""].map(async (query) => (await request.get(`/api/badge/${CACHED_USER}${query}`)).text()),
    );
    await page.setViewportSize({ width: 1000, height: 600 });
    await page.setContent(
      `<body style="margin:0"><div id="badges" style="display:inline-flex;flex-direction:column;gap:16px;padding:24px;background:#f5f3ee">${svgs.map((svg) => `<div>${svg}</div>`).join("")}</div></body>`,
    );
    await page.locator("#badges").screenshot({ path: `${DIR}/badges.png` });
  });

  test("open graph image", async ({ request }) => {
    const response = await request.get(`/report/${CACHED_USER}/opengraph-image`);
    expect(response.ok()).toBe(true);
    writeFileSync(`${DIR}/og-image.png`, await response.body());
  });
});

test.describe("signed in", () => {
  test.use({ storageState: STORAGE_STATE });

  test("dashboard report with evidence", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto(`/dashboard?u=${CACHED_USER}`);
    await expect(page.getByRole("meter", { name: "Developer Intelligence Score" })).toBeVisible();
    await settle(page);
    // Put the top of the report just below the sticky header.
    await page.evaluate(() => {
      const report = document.querySelector('[tabindex="-1"]');
      if (report) window.scrollTo(0, report.getBoundingClientRect().top + window.scrollY - 88);
    });
    await page.screenshot({ path: `${DIR}/dashboard-report.png` });
  });

  test("mock interview", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto(`/report/${CACHED_USER}#interview`);
    await page.getByTestId("mock-open").click();
    const session = page.getByRole("dialog", { name: "Mock interview" });
    await session.getByRole("button", { name: "Typing" }).click();
    const voice = session.getByRole("button", { name: "Interviewer voice on" });
    if ((await voice.count()) > 0 && (await voice.isEnabled())) await voice.click();
    await session.getByTestId("mock-start").click();
    const box = page.getByRole("textbox", { name: "Your answer" });
    await box.fill(
      "I built the analyzer in Python because the parsing was mostly regular expressions. I grouped panics by subsystem, and I tested every parser against real kernel logs with pytest in CI.",
    );
    await settle(page);
    await page.screenshot({ path: `${DIR}/mock-interview.png` });

    await page.getByTestId("mock-done").click();
    const scorecard = session.getByTestId("mock-scorecard");
    for (let step = 0; step < 8; step += 1) {
      await expect(box.or(scorecard)).toBeVisible({ timeout: 15_000 });
      if (await scorecard.isVisible()) break;
      {
        await box.fill(
          "We split the work, and I wrote the data layer because it needed transactions rather than a document store. I measured the slow query, added an index, and checked it with integration tests, um, basically every time.",
        );
        await page.getByTestId("mock-done").click();
      }
    }
    await expect(session.getByTestId("mock-scorecard")).toBeVisible();
    await settle(page);
    await page.screenshot({ path: `${DIR}/mock-scorecard.png` });
  });

  test("role weighting", async ({ page }) => {
    await page.setViewportSize({ width: 1360, height: 1500 });
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto(`/dashboard?u=${CACHED_USER}&role=ml`);
    const meter = page.getByRole("meter", { name: "Developer Intelligence Score" });
    await expect(meter).toBeVisible();
    await settle(page);
    await shootPadded(page, page.getByRole("radiogroup", { name: "Score for role" }).locator(".."), `${DIR}/role-weighting.png`);
  });

  test("job match", async ({ page }) => {
    await page.setViewportSize({ width: 1360, height: 1600 });
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto(`/dashboard?u=${CACHED_USER}#job-fit`);
    const section = page.locator('section[aria-labelledby="job-match-heading"]');
    await section.getByLabel("Job description").fill(readFileSync("src/lib/__tests__/fixtures/ai-engineer-jd.txt", "utf8"));
    await section.getByRole("button", { name: "Match against this job" }).click();
    await expect(section.getByTestId("required-summary")).toBeVisible();
    await settle(page);
    await shootPadded(page, section.locator(".."), `${DIR}/job-match.png`, 0);
  });

  test("three-way match", async ({ page }) => {
    await page.setViewportSize({ width: 1360, height: 1400 });
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto(`/report/${CACHED_USER}#job-fit`);
    const section = page.locator('section[aria-labelledby="job-match-heading"]');
    await section.getByLabel("Job description").fill(readFileSync("src/lib/__tests__/fixtures/ai-engineer-jd.txt", "utf8"));
    await section.getByRole("button", { name: "Add your resume for a three-way match" }).click();
    await section.getByRole("tab", { name: "Paste text" }).click();
    await section.getByLabel("Resume text").fill(readFileSync(RESUME_TEXT_FIXTURE, "utf8"));
    await section.getByRole("button", { name: "Match job, resume and GitHub" }).click();
    const result = section.getByTestId("three-way-result");
    await expect(result.getByTestId("venn-dot")).toHaveCount(15);
    // The dots fly in over 2.6 s.
    await page.waitForTimeout(3_000);
    await settle(page);
    await shootPadded(page, result.getByTestId("three-way-venn").locator("../../.."), `${DIR}/three-way.png`);
  });

  test("skill roadmap", async ({ page }) => {
    await page.setViewportSize({ width: 1360, height: 1200 });
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto(`/report/${CACHED_USER}#job-fit`);
    const section = page.locator('section[aria-labelledby="job-match-heading"]');
    await section.getByLabel("Job description").fill(readFileSync("src/lib/__tests__/fixtures/ai-engineer-jd.txt", "utf8"));
    await section.getByRole("button", { name: "Match against this job" }).click();
    await section.getByRole("button", { name: "Turn this into a roadmap" }).click();
    await expect(page.getByTestId("route-station")).toHaveCount(4);
    // The line draws in over 2.2 s.
    await page.waitForTimeout(2_600);
    await settle(page);
    await shootPadded(page, page.locator("main"), `${DIR}/roadmap.png`, 0);
  });

  test("trust lab", async ({ page }) => {
    await page.setViewportSize({ width: 1360, height: 1000 });
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/trust");
    const lab = page.getByTestId("trust-lab");
    await expect(lab.getByTestId("lab-verdict-text")).toContainText("0 counted");
    // The points count up when the panel comes into view.
    await lab.getByTestId("lab-delta").evaluate((element) => element.scrollIntoView({ block: "center" }));
    await page.waitForTimeout(1_500);
    await settle(page);
    await shootPadded(page, lab, `${DIR}/trust.png`);
  });

  test("shortlist", async ({ page }) => {
    await page.setViewportSize({ width: 1360, height: 1100 });
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/shortlist");
    await page.getByLabel("GitHub usernames").fill(`${SECOND_USER}, ${CACHED_USER}`);
    await page.getByRole("button", { name: /Rank against a job description/ }).click();
    await page.getByLabel("Job description").fill(readFileSync("src/lib/__tests__/fixtures/ai-engineer-jd.txt", "utf8"));
    await page.getByRole("button", { name: "Rank 2 profiles" }).click();
    await expect(page.getByTestId("fit")).toHaveCount(2);
    await page.getByRole("button", { name: /Rank against a job description/ }).click();
    await settle(page);
    await shootPadded(page, page.locator("main"), `${DIR}/shortlist.png`, 0);
  });

  test("compare", async ({ page }) => {
    await page.setViewportSize({ width: 1360, height: 1700 });
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto(`/compare?a=${CACHED_USER}&b=${SECOND_USER}&role=backend`);
    await expect(page.getByText("Fixture Developer").first()).toBeVisible();
    await settle(page);
    await page.screenshot({ path: `${DIR}/compare.png` });
  });

  test("resume check", async ({ page }) => {
    await page.setViewportSize({ width: 1360, height: 1100 });
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/resume-check");
    await page.getByRole("tab", { name: "Paste text" }).click();
    await page.getByLabel("Resume text").fill(readFileSync(RESUME_TEXT_FIXTURE, "utf8"));
    await page.getByRole("button", { name: "Check the resume" }).click();
    await expect(page.getByTestId("resume-check-result")).toBeVisible();
    await settle(page);
    await shootPadded(page, page.getByTestId("resume-check-result"), `${DIR}/resume-check.png`);
  });
});
