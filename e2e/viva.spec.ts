import { expect, type Page, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { CACHED_USER, E2E_DATABASE_URL, E2E_PORT, STORAGE_STATE } from "./config";

/**
 * AI Viva, driven by typing with the interviewer's voice off. The seeded
 * VivaSet holds two template questions about kernel-log-root-cause-analyzer's
 * Python, then questions about whole projects; the e2e server has no AI key, so feedback comes from the rules.
 */

const ORIGIN = `http://localhost:${E2E_PORT}`;
// Strong answers (reasoning and a check, over 40 words) so the interviewer needs no follow-up.
const ANSWER_ONE =
  "I wrote RootCause as a small class because every finding needs a subsystem, a reason and a line number, and I chose that instead of passing dicts around. " +
  "classify_event decides the subsystem with plain string checks, and I tested each branch against real kernel logs to make sure it worked before I trusted the grouping.";
const TEAM_ANSWER =
  "We built the analyzer together as a team. We parsed the kernel logs, we grouped the panics by subsystem, and our parser handled the timestamps. " +
  "We wrote the rules for the root causes and we shipped it to our users after the review we did at the end of the term together.";
const ANSWER_TWO =
  "I raise ParseError from parse_timestamp because a bad timestamp should be skipped rather than crash the whole read, and read_entries catches it for exactly that reason. " +
  "I decided that after I tested it against truncated log files and measured that nothing else broke.";

test.use({ storageState: STORAGE_STATE, reducedMotion: "reduce" });

async function openViva(page: Page, { mute = true } = {}) {
  await page.goto(`/report/${CACHED_USER}#interview`);
  await page.getByTestId("viva-open").click();
  const session = page.getByRole("dialog", { name: "AI Viva" });
  await expect(session.getByTestId("viva-setup")).toBeVisible();
  await session.getByRole("button", { name: "Typing" }).click();
  const voice = session.getByRole("button", { name: "Interviewer voice on" });
  if (mute && (await voice.count()) > 0 && (await voice.isEnabled())) await voice.click();
  return session;
}

async function answer(page: Page, text: string) {
  const box = page.getByRole("textbox", { name: "Your answer" });
  await expect(box).toBeVisible();
  await box.fill(text);
  await page.getByTestId("viva-done").click();
}

test("a typed viva shows the code, then asks about a project, and ends on a scorecard", async ({ page }) => {
  const session = await openViva(page);
  await session.getByTestId("viva-start").click();

  // Question 1: the file, a GitHub link and the question itself.
  await expect(session.getByText("Question 1 of 3")).toBeVisible();
  const snippet = session.getByTestId("viva-snippet");
  await expect(snippet).toContainText("modules/analyzer.py");
  await expect(snippet.getByRole("link", { name: /GitHub/ })).toHaveAttribute("href", /github\.com\/.+\/kernel-log-root-cause-analyzer\/blob\//);
  await expect(snippet.locator("tr[data-hit]").first()).toBeVisible();
  await expect(session.getByTestId("viva-question")).toContainText("modules/analyzer.py");
  await answer(page, ANSWER_ONE);

  await expect(session.getByText("Question 2 of 3")).toBeVisible();
  await expect(session.getByTestId("viva-snippet")).toContainText("modules/parser.py");
  await answer(page, ANSWER_TWO);

  // Question 3 is about a whole project: no excerpt. Only "we": the interviewer asks what they built themselves.
  await expect(session.getByText("Question 3 of 3")).toBeVisible();
  await expect(session.getByTestId("viva-snippet")).toHaveCount(0);
  await expect(session.getByTestId("viva-question")).toContainText("Walk me through");
  await answer(page, TEAM_ANSWER);
  await expect(session.getByTestId("viva-question")).toContainText("did you build yourself");
  await answer(page, "I wrote the subsystem grouping and the timestamp parser.");

  const scorecard = session.getByTestId("viva-scorecard");
  await expect(scorecard).toBeVisible();
  await expect(scorecard.getByTestId("viva-source")).toContainText("DevPulse's rules (no AI)");
  await expect(scorecard.getByTestId("viva-answer")).toHaveCount(3);
  await expect(scorecard.getByTestId("viva-answer").nth(2)).toContainText("Follow-up:");
  // Only the answers about code are held against the code.
  await expect(scorecard.getByTestId("viva-accuracy")).toHaveCount(2);
  await expect(scorecard.getByTestId("viva-correctness")).toHaveCount(2);
  await expect(scorecard.getByTestId("viva-accuracy").first()).toContainText("RootCause");
  await expect(scorecard.getByTestId("viva-code-link").first()).toContainText("modules/analyzer.py");
  const score = Number(await scorecard.getByTestId("viva-score").textContent());
  expect(score).toBeGreaterThan(0);

  await scorecard.getByTestId("viva-restart").click();
  await expect(session.getByTestId("viva-setup")).toBeVisible();
});

test("commit-backed Viva requests attributed excerpts and explains the line coverage", async ({ page }) => {
  await page.route("**/api/viva/questions", async (route) => {
    expect(route.request().postDataJSON()).toMatchObject({ username: CACHED_USER, codeMode: "commit" });
    const response = await route.fetch({ postData: { username: CACHED_USER, codeMode: "public" } });
    expect(response.ok()).toBe(true);
    const result = await response.json();
    result.questions[0].snippet.authorship = { profileLines: 8, attributedLines: 9, codeLines: 10 };
    await route.fulfill({ json: result });
  });
  const session = await openViva(page);
  const mode = session.getByRole("button", { name: "Commit-backed excerpts" });
  await mode.click();
  await expect(mode).toHaveAttribute("aria-pressed", "true");
  await session.getByTestId("viva-start").click();
  await expect(session.getByTestId("viva-snippet")).toContainText(/8 of 10 code lines/);
});

test("without readable code the viva asks about the projects and says why", async ({ page }) => {
  await page.route("**/api/viva/questions", async (route) => {
    const response = await route.fetch();
    const result = await response.json();
    result.questions = result.questions.filter((question: { snippet: unknown }) => question.snippet === null);
    result.reason = "We couldn't find readable source files in this profile's own projects to ask about.";
    await route.fulfill({ json: result });
  });
  const session = await openViva(page);
  await session.getByRole("button", { name: "5 questions" }).click();
  await session.getByTestId("viva-start").click();
  await expect(session.getByText("Question 1 of 3")).toBeVisible();
  await expect(session.getByTestId("viva-question")).toContainText("Walk me through");
  await expect(session.getByText(/These questions are about the projects instead/)).toBeVisible();
});

test("Escape asks before ending, and an unanswered viva just closes", async ({ page }) => {
  const session = await openViva(page);
  await session.getByTestId("viva-start").click();
  await expect(session.getByRole("textbox", { name: "Your answer" })).toBeVisible();
  await page.keyboard.press("Escape");
  const confirm = session.getByRole("alertdialog", { name: "End the viva?" });
  await confirm.getByRole("button", { name: "Keep going" }).click();
  await expect(session).toBeVisible();
  await page.keyboard.press("Escape");
  await confirm.getByRole("button", { name: "End", exact: true }).click();
  await expect(session).toBeHidden();
});

test("typed viva can skip each prompt when the browser has no speech engine", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => Object.defineProperty(window, "speechSynthesis", { value: undefined }));
  const session = await openViva(page);
  await session.getByTestId("viva-start").click();
  const skipPrompt = session.getByRole("button", { name: "Skip to my answer" });
  await skipPrompt.click();
  await answer(page, ANSWER_ONE);
  await skipPrompt.click();
  await session.getByRole("button", { name: "Skip", exact: true }).click();
  await expect(session.getByText("Question 3 of 3")).toBeVisible();
  await skipPrompt.click();
  await session.getByRole("button", { name: "Skip", exact: true }).click();
  await expect(session.getByTestId("viva-scorecard").getByTestId("viva-answer")).toHaveCount(3);
});

test("⌘K opens the viva, also under the old mock interview name", async ({ page }) => {
  await page.goto(`/report/${CACHED_USER}#interview`);
  const palette = page.getByRole("dialog", { name: "Command palette" });
  await expect(async () => {
    await page.keyboard.press("ControlOrMeta+k");
    await expect(palette).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await palette.getByLabel("Search commands").fill("mock interview");
  await palette.getByLabel("Search commands").press("Enter");
  await expect(page.getByRole("dialog", { name: "AI Viva" }).getByTestId("viva-setup")).toBeVisible();
});

test("typed viva can skip a follow-up when speech never finishes", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "speechSynthesis", {
      value: { speak() {}, cancel() {}, getVoices: () => [] },
    });
  });
  const session = await openViva(page, { mute: false });
  await session.getByTestId("viva-start").click();
  const skipPrompt = session.getByRole("button", { name: "Skip to my answer" });
  await skipPrompt.click();
  await answer(page, "Purple bananas drive a bicycle.");
  await expect(session.getByText("Follow-up", { exact: true })).toBeVisible();
  await skipPrompt.press("Enter");
  await expect(session.getByRole("textbox", { name: "Your answer" })).toBeVisible();
  await session.getByRole("button", { name: "Skip", exact: true }).click();
  await expect(session.getByText("Question 2 of 3")).toBeVisible();
  await skipPrompt.click();
  await session.getByRole("button", { name: "Skip", exact: true }).click();
  await expect(session.getByText("Question 3 of 3")).toBeVisible();
  await skipPrompt.click();
  await session.getByRole("button", { name: "Skip", exact: true }).click();

  const scorecard = session.getByTestId("viva-scorecard");
  await expect(scorecard.getByTestId("viva-answer")).toHaveCount(3);
  await expect(scorecard.getByTestId("viva-correctness").first()).toContainText("Unavailable");
  await expect(scorecard.getByTestId("viva-correctness").last()).toContainText("0/5");
});

test("ending a typed viva early grades the submitted answer", async ({ page }) => {
  const session = await openViva(page);
  await session.getByTestId("viva-start").click();
  await answer(page, ANSWER_ONE);
  await expect(session.getByRole("textbox", { name: "Your answer" })).toBeVisible();
  await page.keyboard.press("Escape");
  await session.getByRole("button", { name: "End and get feedback" }).click();
  const scorecard = session.getByTestId("viva-scorecard");
  await expect(scorecard.getByTestId("viva-answer")).toHaveCount(1);
  await expect(scorecard.getByTestId("viva-accuracy")).toContainText("RootCause");
});

test.describe("viva API", () => {
  test("feedback guards: origin, a stale report and a bad index", async ({ page }) => {
    const questions = await page.request.post("/api/viva/questions", { headers: { Origin: ORIGIN }, data: { username: CACHED_USER } });
    const { id, analyzedAt } = await questions.json();
    const body = { username: CACHED_USER, setId: id, analyzedAt, answers: [{ index: 0, transcript: "I wrote RootCause.", followUpTranscript: null, seconds: 5 }] };
    const post = (data: unknown, origin = ORIGIN) => page.request.post("/api/viva/feedback", { headers: { Origin: origin }, data });

    const ok = await post(body);
    expect(ok.status()).toBe(200);
    expect(await ok.json()).toMatchObject({ source: "rules", answers: [{ index: 0, source: "rules", scores: null }] });
    expect((await post(body, "https://evil.example")).status()).toBe(403);
    const stale = await post({ ...body, analyzedAt: "2020-01-01T00:00:00.000Z" });
    expect(stale.status()).toBe(409);
    expect((await stale.json()).error.code).toBe("REPORT_CHANGED");
    expect((await post({ ...body, answers: [{ ...body.answers[0], index: 7 }] })).status()).toBe(400);
    expect((await post({ ...body, answers: [{ ...body.answers[0], transcript: "x".repeat(3_001) }] })).status()).toBe(400);
  });

  test("questions come from the stored set", async ({ page }) => {
    const response = await page.request.post("/api/viva/questions", { headers: { Origin: ORIGIN }, data: { username: CACHED_USER } });
    expect(response.status()).toBe(200);
    const data = await response.json();
    expect(data.questions).toHaveLength(5);
    expect(data.questions[0].snippet.path).toBe("modules/analyzer.py");
  });

  test("feedback uses the published questions even after a different set becomes current", async ({ request }) => {
    const start = () => request.post("/api/viva/questions", { headers: { Origin: ORIGIN }, data: { username: CACHED_USER } });
    const original = await (await start()).json();
    const prisma = new PrismaClient({ datasourceUrl: E2E_DATABASE_URL });
    let replacementId: string | undefined;
    try {
      const previous = await prisma.vivaSet.findUniqueOrThrow({ where: { id: original.id } });
      const replacement = await prisma.vivaSet.create({
        data: {
          username: previous.username,
          version: previous.version,
          analyzedAt: previous.analyzedAt,
          source: "rules",
          questions: [original.questions[1]],
          commitByRepo: {},
          createdAt: new Date(previous.createdAt.getTime() + 1),
          expiresAt: previous.expiresAt,
        },
      });
      replacementId = replacement.id;
      expect((await (await start()).json()).id).toBe(replacementId);
      const response = await request.post("/api/viva/feedback", {
        headers: { Origin: ORIGIN },
        data: {
          setId: original.id,
          username: CACHED_USER,
          analyzedAt: original.analyzedAt,
          answers: [{ index: 0, transcript: "I wrote RootCause.", followUpTranscript: null, seconds: 5 }],
        },
      });
      expect(response.status()).toBe(200);
      expect(await response.json()).toMatchObject({ answers: [{ grounding: { named: ["RootCause"] } }] });
    } finally {
      if (replacementId) await prisma.vivaSet.delete({ where: { id: replacementId } });
      await prisma.$disconnect();
    }
  });
});

test.describe("signed out", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("visitors can't ask for questions or feedback", async ({ request }) => {
    expect((await request.post("/api/viva/questions", { headers: { Origin: ORIGIN }, data: { username: CACHED_USER } })).status()).toBe(401);
    const feedback = { username: CACHED_USER, setId: "b716a923-1262-482a-92e9-9c3af3f2f775", analyzedAt: "x", answers: [{ index: 0, transcript: "I built it." }] };
    expect((await request.post("/api/viva/feedback", { headers: { Origin: ORIGIN }, data: feedback })).status()).toBe(401);
  });
});
