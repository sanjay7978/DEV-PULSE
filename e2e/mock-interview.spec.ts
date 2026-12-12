import { expect, type Page, test } from "@playwright/test";
import { CACHED_USER, E2E_PORT, STORAGE_STATE } from "./config";

/**
 * The voice mock interview, driven by typing (headless Chromium has no
 * microphone) with the interviewer's voice off. The e2e server has no AI
 * key, so questions and feedback come from DevPulse's rules.
 */

const ORIGIN = `http://localhost:${E2E_PORT}`;
const TEAM_ANSWER =
  "We built the analyzer together as a team. We parsed the kernel logs, we grouped the panics by subsystem, and our parser handled the timestamps. " +
  "We wrote the rules for the root causes and we shipped it to our users after the review we did at the end of the term together.";
const STRONG_ANSWER =
  "I built it in Python because the log parsing was mostly regular expressions, rather than a heavier framework. I chose pytest for the tests, " +
  "and I tested every parser against 15 real kernel logs in CI. The trade-off was speed: I measured it and the slowest log took 2 seconds, " +
  "which I decided was fine for a command line tool. Today I would stream the file instead of loading it all at once.";

test.use({ storageState: STORAGE_STATE, reducedMotion: "reduce" });

async function openSession(page: Page) {
  await page.goto(`/report/${CACHED_USER}#interview`);
  await page.getByTestId("mock-open").click();
  const session = page.getByRole("dialog", { name: "Mock interview" });
  await expect(session.getByTestId("mock-setup")).toBeVisible();
  await session.getByRole("button", { name: "Typing" }).click();
  const voice = session.getByRole("button", { name: "Interviewer voice on" });
  if ((await voice.count()) > 0 && (await voice.isEnabled())) await voice.click();
  return session;
}

async function answer(page: Page, text: string) {
  const box = page.getByRole("textbox", { name: "Your answer" });
  await expect(box).toBeVisible();
  await box.fill(text);
  await page.getByTestId("mock-done").click();
}

test("a typed mock interview asks a follow-up and ends on a scorecard", async ({ page }) => {
  const session = await openSession(page);
  await session.getByTestId("mock-start").click();

  await expect(session.getByTestId("mock-question")).toContainText("?");
  await answer(page, TEAM_ANSWER);
  // Only "we": the interviewer asks what they built themselves.
  await expect(session.getByTestId("mock-question")).toContainText("did you build yourself");
  await answer(page, "I wrote the subsystem grouping and the timestamp parser.");

  // Question 2: skipped.
  await expect(session.getByText("Question 2 of 3")).toBeVisible();
  await session.getByRole("button", { name: "Skip", exact: true }).click();

  // Question 3: a strong answer, which needs no follow-up.
  await expect(session.getByText("Question 3 of 3")).toBeVisible();
  await answer(page, STRONG_ANSWER);

  const scorecard = session.getByTestId("mock-scorecard");
  await expect(scorecard).toBeVisible();
  await expect(scorecard.getByTestId("mock-source")).toContainText("DevPulse's rules (no AI)");
  await expect(scorecard.getByTestId("mock-answer")).toHaveCount(3);
  await expect(scorecard.getByTestId("mock-answer").nth(0)).toContainText("Follow-up:");
  await expect(scorecard.getByTestId("mock-answer").nth(1)).toContainText("Skipped.");
  await expect(scorecard.getByTestId("mock-answer").nth(2).locator("mark").first()).toBeVisible();
  const score = Number(await scorecard.getByTestId("mock-score").textContent());
  expect(score).toBeGreaterThan(0);
  expect(score).toBeLessThan(100);

  await scorecard.getByTestId("mock-restart").click();
  await expect(session.getByTestId("mock-setup")).toBeVisible();
});

test("typed mock can skip each prompt when the speech engine is unavailable", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => Object.defineProperty(window, "speechSynthesis", { value: undefined }));
  const session = await openSession(page);
  await session.getByTestId("mock-start").click();
  const skipPrompt = session.getByRole("button", { name: "Skip to my answer" });
  const skipAnswer = session.getByRole("button", { name: "Skip", exact: true });
  await skipPrompt.click();
  await answer(page, TEAM_ANSWER);
  await skipPrompt.click();
  await skipAnswer.click();
  await skipPrompt.click();
  await skipAnswer.click();
  await expect(session.getByText("Question 3 of 3")).toBeVisible();
  await skipPrompt.click();
  await answer(page, STRONG_ANSWER);
  await expect(session.getByTestId("mock-scorecard").getByTestId("mock-answer")).toHaveCount(3);
});

test("Escape asks before ending, and ⌘K opens the interview", async ({ page }) => {
  const session = await openSession(page);
  await session.getByTestId("mock-start").click();
  await expect(page.getByRole("textbox", { name: "Your answer" })).toBeVisible();
  await page.keyboard.press("Escape");
  const confirm = session.getByRole("alertdialog", { name: "End the interview?" });
  await expect(confirm).toBeVisible();
  await confirm.getByRole("button", { name: "Keep going" }).click();
  await expect(session).toBeVisible();
  await page.keyboard.press("Escape");
  await confirm.getByRole("button", { name: "End", exact: true }).click();
  await expect(session).toBeHidden();

  const palette = page.getByRole("dialog", { name: "Command palette" });
  await expect(async () => {
    await page.keyboard.press("ControlOrMeta+k");
    await expect(palette).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await palette.getByLabel("Search commands").fill("mock interview");
  await palette.getByLabel("Search commands").press("Enter");
  await expect(session.getByTestId("mock-setup")).toBeVisible();
});

test.describe("feedback API", () => {
  test("guards: session, origin, size, and a stale report", async ({ page }) => {
    await page.goto(`/report/${CACHED_USER}`);
    const analyzedAt = await page.locator("time").first().getAttribute("datetime");
    const body = { username: CACHED_USER, analyzedAt, answers: [{ index: 0, transcript: "I built it.", followUpTranscript: null, seconds: 5 }] };
    const post = (data: unknown, origin = ORIGIN) => page.request.post("/api/mock-interview/feedback", { headers: { Origin: origin }, data });

    const ok = await post(body);
    expect(ok.status()).toBe(200);
    expect(await ok.json()).toMatchObject({ source: "rules", answers: [{ index: 0, source: "rules", scores: null }] });
    expect((await post(body, "https://evil.example")).status()).toBe(403);
    expect((await post({ ...body, answers: [{ ...body.answers[0], transcript: "x".repeat(3_001) }] })).status()).toBe(400);
    const stale = await post({ ...body, analyzedAt: "2020-01-01T00:00:00.000Z" });
    expect(stale.status()).toBe(409);
    expect((await stale.json()).error.code).toBe("REPORT_CHANGED");
    expect((await post({ ...body, answers: [{ ...body.answers[0], index: 7 }] })).status()).toBe(400);
  });
});

test.describe("signed out", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("visitors can't ask for feedback", async ({ request }) => {
    const body = { username: CACHED_USER, analyzedAt: "x", answers: [{ index: 0, transcript: "I built it.", followUpTranscript: null, seconds: 5 }] };
    expect((await request.post("/api/mock-interview/feedback", { headers: { Origin: ORIGIN }, data: body })).status()).toBe(401);
  });
});
