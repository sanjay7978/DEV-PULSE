import { expect, type Page, test } from "@playwright/test";
import { CACHED_USER, E2E_PORT, STORAGE_STATE } from "./config";

/**
 * AI Viva, driven by typing with the interviewer's voice off. The seeded
 * VivaSet holds two template questions about kernel-log-root-cause-analyzer's
 * Python; the e2e server has no AI key, so feedback comes from the rules.
 */

const ORIGIN = `http://localhost:${E2E_PORT}`;
// Strong answers (reasoning and a check, over 40 words) so the interviewer needs no follow-up.
const ANSWER_ONE =
  "I wrote RootCause as a small class because every finding needs a subsystem, a reason and a line number, and I chose that instead of passing dicts around. " +
  "classify_event decides the subsystem with plain string checks, and I tested each branch against real kernel logs to make sure it worked before I trusted the grouping.";
const ANSWER_TWO =
  "I raise ParseError from parse_timestamp because a bad timestamp should be skipped rather than crash the whole read, and read_entries catches it for exactly that reason. " +
  "I decided that after I tested it against truncated log files and measured that nothing else broke.";

test.use({ storageState: STORAGE_STATE, reducedMotion: "reduce" });

async function openViva(page: Page) {
  await page.goto(`/report/${CACHED_USER}#interview`);
  await page.getByTestId("viva-open").click();
  const session = page.getByRole("dialog", { name: "AI Viva" });
  await expect(session.getByTestId("viva-setup")).toBeVisible();
  await session.getByRole("button", { name: "Typing" }).click();
  const voice = session.getByRole("button", { name: "Interviewer voice on" });
  if ((await voice.count()) > 0 && (await voice.isEnabled())) await voice.click();
  return session;
}

async function answer(page: Page, text: string) {
  const box = page.getByRole("textbox", { name: "Your answer" });
  await expect(box).toBeVisible();
  await box.fill(text);
  await page.getByTestId("viva-done").click();
}

test("a typed viva shows the code with each question and ends on a scorecard", async ({ page }) => {
  const session = await openViva(page);
  await session.getByTestId("viva-start").click();

  // Question 1: the file, a GitHub link and the question itself.
  await expect(session.getByText("Question 1 of 2")).toBeVisible();
  const snippet = session.getByTestId("viva-snippet");
  await expect(snippet).toContainText("modules/analyzer.py");
  await expect(snippet.getByRole("link", { name: /GitHub/ })).toHaveAttribute("href", /github\.com\/.+\/kernel-log-root-cause-analyzer\/blob\//);
  await expect(snippet.locator("tr[data-hit]").first()).toBeVisible();
  await expect(session.getByTestId("viva-question")).toContainText("modules/analyzer.py");
  await answer(page, ANSWER_ONE);

  await expect(session.getByText("Question 2 of 2")).toBeVisible();
  await expect(session.getByTestId("viva-snippet")).toContainText("modules/parser.py");
  await answer(page, ANSWER_TWO);

  const scorecard = session.getByTestId("viva-scorecard");
  await expect(scorecard).toBeVisible();
  await expect(scorecard.getByTestId("viva-source")).toContainText("DevPulse's rules (no AI)");
  await expect(scorecard.getByTestId("viva-answer")).toHaveCount(2);
  await expect(scorecard.getByTestId("viva-accuracy")).toHaveCount(2);
  await expect(scorecard.getByTestId("viva-accuracy").first()).toContainText("RootCause");
  await expect(scorecard.getByTestId("viva-code-link").first()).toContainText("modules/analyzer.py");
  const score = Number(await scorecard.getByTestId("viva-score").textContent());
  expect(score).toBeGreaterThan(0);

  await scorecard.getByTestId("viva-restart").click();
  await expect(session.getByTestId("viva-setup")).toBeVisible();
});

test("⌘K opens the viva", async ({ page }) => {
  await page.goto(`/report/${CACHED_USER}#interview`);
  const palette = page.getByRole("dialog", { name: "Command palette" });
  await expect(async () => {
    await page.keyboard.press("ControlOrMeta+k");
    await expect(palette).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await palette.getByLabel("Search commands").fill("viva");
  await palette.getByLabel("Search commands").press("Enter");
  await expect(page.getByRole("dialog", { name: "AI Viva" }).getByTestId("viva-setup")).toBeVisible();
});

test.describe("viva API", () => {
  test("feedback guards: origin, a stale report and a bad index", async ({ page }) => {
    await page.goto(`/report/${CACHED_USER}`);
    const analyzedAt = await page.locator("time").first().getAttribute("datetime");
    const body = { username: CACHED_USER, analyzedAt, answers: [{ index: 0, transcript: "I wrote RootCause.", followUpTranscript: null, seconds: 5 }] };
    const post = (data: unknown, origin = ORIGIN) => page.request.post("/api/viva/feedback", { headers: { Origin: origin }, data });

    const ok = await post(body);
    expect(ok.status()).toBe(200);
    expect(await ok.json()).toMatchObject({ source: "rules", answers: [{ index: 0, source: "rules", scores: null }] });
    expect((await post(body, "https://evil.example")).status()).toBe(403);
    const stale = await post({ ...body, analyzedAt: "2020-01-01T00:00:00.000Z" });
    expect(stale.status()).toBe(409);
    expect((await stale.json()).error.code).toBe("REPORT_CHANGED");
    expect((await post({ ...body, answers: [{ ...body.answers[0], index: 7 }] })).status()).toBe(400);
  });

  test("questions come from the stored set", async ({ page }) => {
    const response = await page.request.post("/api/viva/questions", { headers: { Origin: ORIGIN }, data: { username: CACHED_USER } });
    expect(response.status()).toBe(200);
    const data = await response.json();
    expect(data.questions).toHaveLength(2);
    expect(data.questions[0].snippet.path).toBe("modules/analyzer.py");
  });
});

test.describe("signed out", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("visitors can't ask for questions", async ({ request }) => {
    expect((await request.post("/api/viva/questions", { headers: { Origin: ORIGIN }, data: { username: CACHED_USER } })).status()).toBe(401);
  });
});
