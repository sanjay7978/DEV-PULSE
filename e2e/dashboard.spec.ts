import { readFileSync } from "node:fs";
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

  test("match the report against a job description", async ({ page }) => {
    await page.goto(`/dashboard?u=${CACHED_USER}`);
    await expect(page.getByRole("meter", { name: "Developer Intelligence Score" })).toBeVisible();

    const section = page.locator('section[aria-labelledby="job-match-heading"]');
    const button = section.getByRole("button", { name: "Match against this job" });
    await section.getByLabel("Job description").fill("Too short");
    await expect(button).toBeDisabled();

    await section.getByLabel("Job description").fill(readFileSync("src/lib/__tests__/fixtures/ai-engineer-jd.txt", "utf8"));
    await button.click();

    // No LLM key on the e2e server: requirements come from the keyword rules; the match is deterministic.
    await expect(section.getByTestId("required-summary")).toHaveText(/\d+ of \d+ required skills demonstrated/);
    await expect(section.getByRole("meter", { name: "Job fit score" })).toBeVisible();
    const postgres = section.locator('li[data-status="demonstrated"]').filter({ hasText: "PostgreSQL" });
    await expect(postgres.getByRole("link").first()).toHaveAttribute("href", new RegExp(`github\\.com/${CACHED_USER}/`));
    await expect(section.locator('li[data-status="no-evidence"]').filter({ hasText: "Continuous integration" })).toBeVisible();
    await expect(section.getByText("Requirements extracted by DevPulse keyword rules")).toBeVisible();

    await section.getByRole("button", { name: "Try another job" }).click();
    await expect(section.getByLabel("Job description")).toBeVisible();
  });

  test("ask a question about the profile", async ({ page }) => {
    await page.goto(`/dashboard?u=${CACHED_USER}`);
    const chat = page.locator('section[aria-labelledby="profile-chat-heading"]');
    await chat.getByRole("button", { name: "How do they test their code?" }).click();

    // No LLM or GitHub token on the e2e server: the index is built from report facts, retrieval is
    // full-text only, and the answer falls back to showing the retrieved passages.
    const answer = chat.getByTestId("chat-answer");
    await expect(answer).toContainText("AI answers aren't available right now");
    await expect(answer.locator('li[data-kind="fact"]').first()).toContainText("Code evidence");
    await expect(chat.getByText("How do they test their code?")).toBeVisible();

    // A follow-up reuses the index.
    await chat.getByLabel("Ask a question about this profile").fill("What databases do they use?");
    await chat.getByLabel("Ask a question about this profile").press("Enter");
    await expect(chat.getByTestId("chat-answer")).toHaveCount(2);

    await chat.getByRole("button", { name: "Clear chat" }).click();
    await expect(chat.getByTestId("chat-answer")).toHaveCount(0);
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
