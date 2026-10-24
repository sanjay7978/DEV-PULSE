import { expect, type Page, test } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { CACHED_USER, CODING, HIRING_WORKSPACE, SECOND_USER, STORAGE_STATE } from "./config";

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
  await page.waitForTimeout(800);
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
    await expect(page.getByTestId("score-history-headline")).toBeVisible();
    const card = page.getByRole("heading", { name: "Progress and next steps" }).locator("..");
    await shootPadded(page, card, `${DIR}/progress.png`, 0);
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
    await page.goto(`/dashboard?u=${CACHED_USER}`);
    const section = page.locator('section[aria-labelledby="job-match-heading"]');
    await section.getByLabel("Job description").fill(readFileSync("src/lib/__tests__/fixtures/ai-engineer-jd.txt", "utf8"));
    await section.getByRole("button", { name: "Match against this job" }).click();
    await expect(section.getByTestId("required-summary")).toBeVisible();
    await settle(page);
    await shootPadded(page, section.locator(".."), `${DIR}/job-match.png`, 0);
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

  test("hiring pipeline board", async ({ page, baseURL }) => {
    const headers = { Origin: baseURL! };
    const api = `/api/workspaces/${HIRING_WORKSPACE.slug}`;
    const job = (await (
      await page.request.post(`${api}/jobs`, {
        data: { title: "AI Engineer Intern, 2027", type: "internship", status: "open", rolePreset: "general", location: "Bengaluru", description: readFileSync("src/lib/__tests__/fixtures/ai-engineer-jd.txt", "utf8") },
        headers,
      })
    ).json()) as { id: string };
    const people: Array<[string, string, string, number, string]> = [
      ["Sanjay R", CACHED_USER, "Anna University", 2027, "interview"],
      ["Fixture Developer", SECOND_USER, "VIT Vellore", 2026, "screened"],
      ["Meera Iyer", "", "IIIT Hyderabad", 2027, "applied"],
      ["Arjun Nair", "", "NIT Trichy", 2026, "applied"],
    ];
    for (const [name, githubUsername, college, graduationYear, stage] of people) {
      const { id } = (await (await page.request.post(`${api}/candidates`, { data: { name, githubUsername, college, graduationYear, jobId: job.id }, headers })).json()) as { id: string };
      void id;
      if (stage !== "applied") {
        await page.goto(`/w/${HIRING_WORKSPACE.slug}/jobs/${job.id}`);
        await page.getByLabel(`Move ${name} to`).selectOption(stage);
        await expect(page.locator(`section[data-stage="${stage}"]`)).toContainText(name);
      }
    }
    await page.setViewportSize({ width: 1600, height: 1100 });
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto(`/w/${HIRING_WORKSPACE.slug}/jobs/${job.id}`);
    await page.getByRole("button", { name: "Add a candidate" }).waitFor();
    await settle(page);
    await page.screenshot({ path: `${DIR}/hiring-board.png` });
  });

  test("problem solving (LeetCode + Codeforces)", async ({ page, baseURL }) => {
    const created = await page.request.post(`/api/workspaces/${HIRING_WORKSPACE.slug}/candidates`, {
      data: { name: "Ananya Rao", college: "BITS Pilani", graduationYear: 2027, leetcodeUsername: CODING.leetcode, codeforcesHandle: CODING.codeforces },
      headers: { Origin: baseURL! },
    });
    const { id } = (await created.json()) as { id: string };
    await page.setViewportSize({ width: 1360, height: 1100 });
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto(`/w/${HIRING_WORKSPACE.slug}/candidates/${id}`);
    await page.getByTestId("coding-leetcode").getByText(/How the \d+ is calculated/).click();
    await settle(page);
    await shootPadded(page, page.locator('section[aria-labelledby="problem-solving"]'), `${DIR}/problem-solving.png`);
  });
});
