import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { CACHED_USER, SECOND_USER, STORAGE_STATE, UNCACHED_USER } from "./config";

test.use({ storageState: STORAGE_STATE });

test.describe.serial("signed-in flows", () => {
  test("analyze a profile, switch role, and read the interview questions", async ({ page }) => {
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

    // Interview lives in the Learn mode.
    await page.getByRole("radio", { name: "Learn" }).click();
    await page.getByRole("tab", { name: "Interview" }).click();
    await expect(page).toHaveURL(/#interview$/);
    await page.getByRole("button", { name: "Show the questions" }).click();
    await expect(page.getByRole("button", { name: "Copy all" })).toBeVisible();
    const questions = page.getByTestId("viva-list").getByRole("listitem");
    await expect(questions).toHaveCount(5);
    await expect(questions.first()).toContainText("kernel-log-root-cause-analyzer/modules/analyzer.py");
    await expect(questions.nth(2)).toContainText("Walk me through");
  });

  test("match the report against a job description", async ({ page }) => {
    await page.goto(`/dashboard?u=${CACHED_USER}`);
    await expect(page.getByRole("meter", { name: "Developer Intelligence Score" })).toBeVisible();
    await page.getByRole("radio", { name: "Hire" }).click();
    await expect(page.getByRole("tab", { name: "Job fit" })).toHaveAttribute("aria-selected", "true");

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

  test("a claim taken from a README is labelled where it is made", async ({ page }) => {
    const source = (id: number, kind: "fact" | "readme") => ({ id, kind, repo: "bakery-ai-agent", heading: null, snippet: "text" });
    const result = { answer: "They use OpenAI [S1]. It takes orders by voice [S2].", citations: [1, 2], sources: [source(1, "fact"), source(2, "readme")], unsupported: false, source: "gemini" };
    await page.route("**/api/profile-chat", (route) => route.fulfill({ contentType: "application/x-ndjson", body: `${JSON.stringify({ type: "result", result })}\n` }));
    await page.goto(`/dashboard?u=${CACHED_USER}#chat`);
    const chat = page.locator('section[aria-labelledby="profile-chat-heading"]');
    await chat.getByRole("button", { name: "How do they test their code?" }).click();
    const answer = chat.getByTestId("chat-answer");
    await expect(answer.getByRole("link", { name: "README S2, self-reported source" })).toHaveText("README S2");
    await expect(answer.getByRole("link", { name: "S1, source" })).toHaveText("S1");
  });

  test("ask a question about the profile", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    // The tab is in the URL, so a link opens straight to it.
    await page.goto(`/dashboard?u=${CACHED_USER}#chat`);
    await expect(page.getByRole("tab", { name: "Chat" })).toHaveAttribute("aria-selected", "true");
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

    await chat.getByLabel("Ask a question about this profile").fill("zyzzyvafixturequorum");
    await chat.getByLabel("Ask a question about this profile").press("Enter");
    await expect(chat.getByTestId("chat-answer").nth(2)).toContainText("I couldn't find evidence");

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

test.describe("developer hub", () => {
  test("tabs switch with the keyboard, keep the role in the URL, and show every inspected repo", async ({ page }) => {
    await page.goto(`/dashboard?u=${CACHED_USER}&role=backend`);
    const overview = page.getByRole("tab", { name: "Overview" });
    await expect(overview).toHaveAttribute("aria-selected", "true");
    await overview.focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("tab", { name: "Skills" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("heading", { name: "Skill coverage" })).toBeVisible();
    await expect(page).toHaveURL(/role=backend.*#skills$/);

    await page.getByRole("tab", { name: "Projects" }).click();
    const cards = page.getByTestId("project-card");
    await expect(cards.first()).toBeVisible();
    const all = await cards.count();
    await page.getByRole("button", { name: /^With tests/ }).click();
    await expect(cards.filter({ hasText: "Tests" }).first()).toBeVisible();
    expect(await cards.count()).toBeLessThan(all);
    await expect(cards.filter({ hasText: "kernel-log-root-cause-analyzer" })).toContainText("19 commits");
  });

  test("the resume check runs inside the report", async ({ page }) => {
    await page.goto(`/dashboard?u=${CACHED_USER}`);
    await page.getByRole("link", { name: "Check a resume" }).click();
    await expect(page.getByRole("tab", { name: "Resume" })).toHaveAttribute("aria-selected", "true");
    const panel = page.getByRole("tabpanel", { name: "Resume" });
    await expect(panel.getByLabel("GitHub username")).toHaveValue(CACHED_USER);
    await panel.getByRole("tab", { name: "Paste text" }).click();
    await panel.getByLabel("Resume text").fill(readFileSync("e2e/fixtures/resume-sanjay.txt", "utf8"));
    await panel.getByRole("button", { name: "Check the resume" }).click();
    await expect(panel.getByTestId("resume-summary")).toHaveText(/^\d+ of \d+ checkable claims are backed by public code$/);
  });

  test("the command palette jumps to tabs and pages", async ({ page }) => {
    await page.goto(`/dashboard?u=${CACHED_USER}`);
    await expect(page.getByRole("meter", { name: "Developer Intelligence Score" })).toBeVisible();
    await page.keyboard.press("ControlOrMeta+k");
    const palette = page.getByRole("dialog", { name: "Command palette" });
    await expect(palette).toBeVisible();
    await palette.getByLabel("Search commands").fill("projects");
    await palette.getByLabel("Search commands").press("Enter");
    await expect(palette).toBeHidden();
    await expect(page.getByRole("tab", { name: "Projects" })).toHaveAttribute("aria-selected", "true");

    await page.getByRole("button", { name: /Open command palette/ }).click();
    await palette.getByLabel("Search commands").fill("shortlist");
    await expect(palette.getByRole("option").first()).toContainText("Shortlist");
    await palette.getByLabel("Search commands").press("Enter");
    await expect(page).toHaveURL(/\/shortlist$/);
  });
});

