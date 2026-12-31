import { expect, test } from "@playwright/test";
import { PrismaClient, type Prisma } from "@prisma/client";
import { CACHED_USER, E2E_DATABASE_URL, UNCACHED_USER } from "./config";

/**
 * One free analysis a day for signed-out visitors. The e2e server has no
 * GitHub token, so the free run itself fails ("Analysis failed"), but it still
 * uses up the day's allowance, and the next attempt asks the visitor to sign in.
 * The limit is per IP too, so this file owns the visitor allowance for the run.
 */

test.describe.configure({ mode: "serial" });

test("a visitor can start one analysis, then is asked to sign in", async ({ page, context }) => {
  await page.goto(`/report/${UNCACHED_USER}`);
  const card = page.getByTestId("free-analysis");
  await expect(card.getByRole("heading", { name: `@${UNCACHED_USER}` })).toBeVisible();
  await expect(card).toContainText("1 free analysis a day");

  await card.getByTestId("free-analysis-start").click();
  const failed = page.getByTestId("free-analysis-error");
  await expect(failed).toContainText("temporarily unavailable");
  const cookie = (await context.cookies()).find((entry) => entry.name === "dp_anon");
  expect(cookie?.httpOnly).toBe(true);

  await failed.getByRole("button", { name: "Try again" }).click();
  const limited = page.getByTestId("free-analysis-limit");
  await expect(limited).toContainText("Today's free analysis is used");
  await expect(limited.getByRole("link", { name: /Sign in/ })).toHaveAttribute("href", `/api/auth/login?next=${encodeURIComponent(`/dashboard?u=${UNCACHED_USER}`)}`);
});

test("over the limit the API says so, and a stored report still opens", async ({ request, baseURL }) => {
  const fresh = await request.post("/api/analyze", { data: { username: "someone-new" }, headers: { Origin: baseURL! } });
  expect(fresh.status()).toBe(429);
  expect((await fresh.json()).error.code).toBe("ANON_LIMIT");
  // A refresh from a visitor is just a read of the stored report.
  const stored = await request.post("/api/analyze", { data: { username: "sanjay7978", refresh: true }, headers: { Origin: baseURL! } });
  expect(stored.status()).toBe(200);
});

test("the landing search starts the free analysis for a profile without a report", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("search", { name: "Analyze a GitHub profile" }).getByLabel("GitHub username").fill(UNCACHED_USER);
  await page.getByRole("button", { name: /Analyze free/ }).click();
  await expect(page).toHaveURL(new RegExp(`/report/${UNCACHED_USER}$`));
  await expect(page.getByTestId("free-analysis-limit")).toBeVisible();
});

for (const [code, message] of [
  ["GITHUB_USER_NOT_FOUND", "No GitHub account exists with that username"],
  ["GITHUB_ORGANIZATION", "That's an organization account"],
]) {
  test(`a visitor can recover after ${code}`, async ({ page }) => {
    await page.route("**/api/analyze", (route) => route.fulfill({
      status: 422,
      json: { error: { code, message } },
    }));
    await page.goto("/");
    const form = page.getByRole("search", { name: "Analyze a GitHub profile" });
    await form.getByLabel("GitHub username").fill("bad user");
    await form.getByRole("button", { name: "Analyze free" }).click();
    await expect(form.getByRole("alert")).toContainText("Enter a GitHub username");
    await form.getByLabel("GitHub username").fill("uncached-account");
    await form.getByRole("button", { name: "Analyze free" }).click();
    const error = page.getByRole("alert").filter({ hasText: message });
    await expect(error).toBeVisible();
    await error.getByRole("link", { name: "Analyze another profile" }).click();
    await expect(page).toHaveURL("/");
  });
}

for (const from of ["the report page", "the landing search"]) {
  test(`the tab title follows the report once a free analysis from ${from} finishes`, async ({ page }) => {
    const username = "fresh-report";
    const prisma = new PrismaClient({ datasourceUrl: E2E_DATABASE_URL });
    try {
      // No GitHub in e2e: the "analysis" stores a copy of a seeded report, like the real route does.
      await page.route("**/api/analyze", async (route) => {
        const row = await prisma.analysis.findFirstOrThrow({ where: { username: CACHED_USER }, orderBy: { createdAt: "desc" }, select: { scoringVersion: true, expiresAt: true, result: true } });
        const result = row.result as Prisma.JsonObject;
        const copy = { ...result, profile: { ...(result.profile as Prisma.JsonObject), username } };
        await prisma.analysis.create({ data: { ...row, username, result: copy } });
        await route.fulfill({ json: copy });
      });
      if (from === "the report page") {
        await page.goto(`/report/${username}`);
        await expect(page).toHaveTitle(/no report yet/);
        await page.getByTestId("free-analysis-start").click();
      } else {
        await page.goto("/");
        const form = page.getByRole("search", { name: "Analyze a GitHub profile" });
        await form.getByLabel("GitHub username").fill(username);
        await form.getByRole("button", { name: "Analyze free" }).click();
      }
      await expect(page.getByTestId("headline-facts")).toBeVisible();
      await expect(page).toHaveTitle(/\d+\/100/);
    } finally {
      await prisma.analysis.deleteMany({ where: { username } });
      await prisma.$disconnect();
    }
  });
}
