import { readFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { expect, test } from "@playwright/test";
import { analysisResultSchema } from "../src/lib/schemas";
import { CACHED_USER, E2E_DATABASE_URL, E2E_PORT, OTHER_ROADMAP_ID, RESUME_TEXT_FIXTURE, STORAGE_STATE } from "./config";

/**
 * Skill-gap roadmaps. No LLM key on the e2e server: the JD goes through the
 * keyword rules, and roadmaps are deterministic anyway.
 */

const ORIGIN = `http://localhost:${E2E_PORT}`;
const JD = readFileSync("src/lib/__tests__/fixtures/ai-engineer-jd.txt", "utf8");

test.describe.serial("signed in", () => {
  test.use({ storageState: STORAGE_STATE, reducedMotion: "reduce" });

  test("a job match becomes a roadmap with stations, rules and projected fit", async ({ page }) => {
    await page.goto(`/report/${CACHED_USER}#job-fit`);
    const section = page.locator('section[aria-labelledby="job-match-heading"]');
    await section.getByLabel("Job description").fill(JD);
    await section.getByRole("button", { name: "Match against this job" }).click();
    await section.getByRole("button", { name: "Turn this into a roadmap" }).click();

    await expect(page).toHaveURL(/\/roadmap\/[a-z0-9]+$/);
    await expect(page.getByTestId("roadmap-title")).toHaveText("AI Engineer (Full-stack) at Example Labs");
    await expect(page.getByTestId("route-station")).toHaveCount(4);
    // "OpenAI or Anthropic" counts as one requirement that OpenAI in code already meets.
    await expect(page.getByTestId("stat-fit")).toContainText("74%");
    await expect(page.getByTestId("stat-fit")).toContainText("100%");

    const first = page.getByTestId("milestone").first();
    await expect(first).toContainText("Make kernel-log-root-cause-analyzer production-ready");
    await expect(first.getByRole("link", { name: /kernel-log-root-cause-analyzer/ })).toHaveAttribute("href", /github\.com\/sanjay7978\/kernel-log-root-cause-analyzer/);
    await expect(first).toContainText(".github/workflows/");
    // The rule follows the project it names (Python here).
    await expect(first).toContainText("run: pytest");
    // A README mention isn't progress.
    const ai = page.getByTestId("milestone").filter({ hasText: "AI tool" });
    await expect(ai).toHaveAttribute("data-status", "todo");
    await expect(ai.locator('[data-testid="milestone-check"][data-status="mentioned"]').first()).toContainText("Mentioned, but not shown in code, in");

    // A station jumps to its card.
    await page.getByTestId("route-station").nth(1).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#milestone-2$/);

    // Use the actual cached report as the re-check response even if earlier tests took long enough to age it.
    await page.route("**/api/analyze", async (route) => {
      expect(route.request().postDataJSON()).toMatchObject({ username: CACHED_USER, refresh: true });
      const response = await route.fetch({ postData: { username: CACHED_USER } });
      expect(response.ok()).toBe(true);
      await route.fulfill({ response });
    });
    await page.getByRole("button", { name: "Re-check my GitHub" }).click();
    await expect(page.getByText("The recent report was reused")).toBeVisible();

    // Rename.
    await page.getByRole("button", { name: "Rename roadmap" }).click();
    await page.getByLabel("Roadmap name").fill("AI engineer plan");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByTestId("roadmap-title")).toHaveText("AI engineer plan");
    await expect(page.getByRole("status").filter({ hasText: "Roadmap name saved." })).toBeVisible();
  });

  test("a repo fix with a ready-made change links to Fix my profile", async ({ page }) => {
    await page.goto("/roadmap");
    await page.getByRole("link", { name: /AI engineer plan/ }).click();
    const first = page.getByTestId("milestone").first();
    await expect(first).toContainText("Follow Fix my profile for kernel-log-root-cause-analyzer: CI.");
    await expect(page.getByTestId("milestone-fix-link")).toHaveCount(1);
    await first.getByTestId("milestone-fix-link").click();
    await expect(page).toHaveURL(/\/report\/[^/]+#fix-plan$/);
    await expect(page.getByTestId("fix-plan-section")).toBeInViewport();
    await expect(page.getByRole("heading", { name: "Build and test kernel-log-root-cause-analyzer on every push" })).toBeVisible();
  });

  test("a controlled change in repository evidence completes a saved milestone", async ({ page }) => {
    await page.goto("/roadmap");
    await page.getByRole("link", { name: /AI engineer plan/ }).click();
    const before = page.getByTestId("milestone").first();
    await expect(before).toHaveAttribute("data-status", /todo|in-progress/);

    const db = new PrismaClient({ datasourceUrl: E2E_DATABASE_URL });
    try {
      const original = await db.analysis.findFirstOrThrow({ where: { username: CACHED_USER }, orderBy: { createdAt: "desc" } });
      const report = analysisResultSchema.parse(original.result);
      const signals = report.scoring.categories.flatMap((category) => category.signals);
      for (const [id, detail] of [["ci", "A passing test workflow"], ["containers", "A checked-in Dockerfile"]]) {
        const signal = signals.find((item) => item.id === id);
        if (!signal) throw new Error(`Fixture is missing ${id}`);
        signal.points = 1;
        signal.evidence = [{ repo: "kernel-log-root-cause-analyzer", detail }];
      }
      report.meta = { ...report.meta, analyzedAt: new Date(Date.now() + 1_000).toISOString(), cached: false };
      try {
        await page.route("**/api/analyze", async (route) => {
          expect(route.request().postDataJSON()).toMatchObject({ username: CACHED_USER, refresh: true });
          await db.analysis.update({ where: { id: original.id }, data: { result: JSON.parse(JSON.stringify(report)) } });
          await route.fulfill({ json: report });
        });
        await page.getByRole("button", { name: "Re-check my GitHub" }).click();
        await expect(page.locator('p[aria-live="polite"]').filter({ hasText: "Milestone completed:" })).toBeVisible();
        await expect(page.getByTestId("milestone").first()).toHaveAttribute("data-status", "done");
      } finally {
        await db.analysis.update({ where: { id: original.id }, data: { result: JSON.parse(JSON.stringify(original.result)) } });
      }
    } finally {
      await db.$disconnect();
    }
  });

  test("a three-way match carries the resume into the roadmap", async ({ page }) => {
    await page.goto(`/report/${CACHED_USER}#job-fit`);
    const section = page.locator('section[aria-labelledby="job-match-heading"]');
    await section.getByLabel("Job description").fill(JD);
    await section.getByRole("button", { name: "Add your resume for a three-way match" }).click();
    await section.getByRole("tab", { name: "Paste text" }).click();
    await section.getByLabel("Resume text").fill(readFileSync(RESUME_TEXT_FIXTURE, "utf8"));
    await section.getByRole("button", { name: "Match job, resume and GitHub" }).click();
    await section.getByTestId("three-way-result").getByRole("button", { name: "Turn this into a roadmap" }).click();

    await expect(page).toHaveURL(/\/roadmap\/[a-z0-9]+$/);
    await expect(page.getByTestId("stat-backed")).toBeVisible();
    // Nothing in this profile calls for Kubernetes, so it isn't pushed into an unrelated repo.
    const prove = page.getByTestId("milestone").filter({ hasText: "Back up your resume: Kubernetes" });
    await expect(prove).toContainText("Don't add it to one just for show");
    await expect(prove).toContainText("New mini-project");
  });

  test("the list shows progress and deletes", async ({ page }) => {
    await page.goto("/roadmap");
    const items = page.getByTestId("roadmap-item");
    await expect(items).toHaveCount(2);
    await expect(items.filter({ hasText: "AI engineer plan" })).toContainText("0 of 4 milestones done");
    await expect(page.getByText("Someone else's plan")).toHaveCount(0);

    page.once("dialog", (dialog) => dialog.accept());
    await items.filter({ hasText: "AI engineer plan" }).getByRole("button", { name: "Delete AI engineer plan" }).click();
    await expect(items).toHaveCount(1);
  });

  test("someone else's roadmap is a 404", async ({ page, request }) => {
    const response = await page.goto(`/roadmap/${OTHER_ROADMAP_ID}`);
    expect(response?.status()).toBe(404);
    const rename = await request.patch(`/api/roadmaps/${OTHER_ROADMAP_ID}`, { data: { title: "Mine now" }, headers: { origin: ORIGIN } });
    expect(rename.status()).toBe(404);
    const remove = await request.delete(`/api/roadmaps/${OTHER_ROADMAP_ID}`, { headers: { origin: ORIGIN } });
    expect(remove.status()).toBe(404);
  });

  test("⌘K opens the roadmaps page", async ({ page }) => {
    await page.goto("/dashboard");
    const palette = page.getByRole("dialog", { name: "Command palette" });
    await expect(async () => {
      await page.keyboard.press("ControlOrMeta+k");
      await expect(palette).toBeVisible({ timeout: 1_000 });
    }).toPass();
    await palette.getByLabel("Search commands").fill("roadmap");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/roadmap$/);
  });
});

test.describe("API guards", () => {
  const body = { username: CACHED_USER, title: "Plan", source: "job", requirements: [{ name: "Rust", kind: "language", importance: "required", onResume: false }] };

  test("visitors get 401 and the page sends them to sign in", async ({ page, request }) => {
    expect((await request.post("/api/roadmaps", { data: body, headers: { origin: ORIGIN } })).status()).toBe(401);
    expect((await request.get("/api/roadmaps")).status()).toBe(401);
    await page.goto("/roadmap");
    await expect(page).not.toHaveURL(/\/roadmap$/);
  });

  test.describe("signed in", () => {
    test.use({ storageState: STORAGE_STATE });
    test("rejects cross-origin, invalid and plan-less requests", async ({ request }) => {
      expect((await request.post("/api/roadmaps", { data: body, headers: { origin: "https://evil.example" } })).status()).toBe(403);
      const tooMany = { ...body, requirements: Array.from({ length: 41 }, (_, index) => ({ ...body.requirements[0], name: `Skill ${index}` })) };
      expect((await request.post("/api/roadmaps", { data: tooMany, headers: { origin: ORIGIN } })).status()).toBe(400);
      expect((await request.post("/api/roadmaps", { data: { ...body, target: true }, headers: { origin: ORIGIN } })).status()).toBe(400);
      // React is already in the code: nothing to plan.
      const nothing = { ...body, requirements: [{ name: "React", kind: "technology", importance: "required", onResume: true }] };
      expect((await request.post("/api/roadmaps", { data: nothing, headers: { origin: ORIGIN } })).status()).toBe(400);
      expect((await request.post("/api/roadmaps", { data: { ...body, username: "not-in-cache" }, headers: { origin: ORIGIN } })).status()).toBe(404);
    });
  });
});
