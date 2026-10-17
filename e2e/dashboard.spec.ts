import { expect, test } from "@playwright/test";
import { CACHED_USER, SECOND_USER, STORAGE_STATE, UNCACHED_USER } from "./config";

test.use({ storageState: STORAGE_STATE });

test.describe.serial("signed-in flows", () => {
  test("analyze a profile, switch role, and generate interview questions", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page.getByText("Welcome, Erin")).toBeVisible();

    await page.getByLabel("GitHub username").fill(CACHED_USER);
    await page.getByRole("button", { name: "Analyze profile" }).click();

    const meter = page.getByRole("meter", { name: "Developer Intelligence Score" });
    await expect(meter).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`[?&]u=${CACHED_USER}`));
    const generalScore = await meter.getAttribute("aria-valuenow");

    // Role weights are applied client-side to the same signals.
    await page.getByRole("radio", { name: "Frontend" }).click();
    await expect(page.getByRole("radio", { name: "Frontend" })).toHaveAttribute("aria-checked", "true");
    await expect(page).toHaveURL(/[?&]role=frontend/);
    await expect(page.getByText(`General score: ${generalScore}`)).toBeVisible();

    // No LLM key on the e2e server, so these come from the deterministic fallback.
    await page.getByRole("button", { name: "Generate interview questions" }).click();
    await expect(page.getByRole("button", { name: "Copy all" })).toBeVisible();
    await expect(page.locator('section[aria-labelledby="interview-heading"] li').first()).toBeVisible();
  });

  test("history lists analyzed profiles and can remove them", async ({ page }) => {
    await page.goto("/dashboard");
    const history = page.locator('section[aria-labelledby="history-heading"]');
    await expect(history.getByText(CACHED_USER).first()).toBeVisible();

    await history.getByRole("button", { name: `Remove ${CACHED_USER} from history` }).click();
    await expect(history.getByRole("button", { name: `Remove ${CACHED_USER} from history` })).toHaveCount(0);
    await page.reload();
    await expect(history.getByRole("button", { name: `Remove ${CACHED_USER} from history` })).toHaveCount(0);
  });

  test("deep link re-opens a cached report", async ({ page }) => {
    await page.goto(`/dashboard?u=${CACHED_USER}&role=backend`);
    await expect(page.getByRole("meter", { name: "Developer Intelligence Score" })).toBeVisible();
    await expect(page.getByRole("radio", { name: "Backend" })).toHaveAttribute("aria-checked", "true");
  });

  test("client-side validation catches bad usernames", async ({ page }) => {
    await page.goto("/dashboard");
    await page.getByLabel("GitHub username").fill("bad name!");
    await page.getByRole("button", { name: "Analyze profile" }).click();
    await expect(page.locator("#username-error")).toBeVisible();
  });

  test("a GitHub outage shows a retryable error, not a crash", async ({ page }) => {
    await page.goto("/dashboard");
    await page.getByLabel("GitHub username").fill(UNCACHED_USER);
    await page.getByRole("button", { name: "Analyze profile" }).click();

    // Next.js renders its own empty role="alert" route announcer, so narrow to ours.
    const alert = page.getByRole("alert").filter({ hasText: "Analysis failed" });
    await expect(alert.getByRole("heading", { name: "Analysis failed" })).toBeVisible();
    await expect(alert).toContainText("temporarily unavailable");
    await expect(alert.getByRole("button", { name: "Try again" })).toBeVisible();
  });

  test("compare two cached profiles side by side", async ({ page }) => {
    await page.goto(`/compare?a=${CACHED_USER}&b=${SECOND_USER}`);
    // The display name only appears once the comparison view has rendered both reports.
    await expect(page.getByText("Fixture Developer").first()).toBeVisible();
    await expect(page.getByText(CACHED_USER).first()).toBeVisible();
  });
});
