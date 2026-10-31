import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { CACHED_USER, E2E_PORT, RESUME_TEXT_FIXTURE, STORAGE_STATE } from "./config";

/**
 * Three-way match: job description + resume + GitHub. The e2e server has no
 * LLM key, so the JD goes through the keyword rules, and the resume's claims
 * come from the extraction global-setup seeds.
 */

const ORIGIN = `http://localhost:${E2E_PORT}`;
const JD = readFileSync("src/lib/__tests__/fixtures/ai-engineer-jd.txt", "utf8");
const RESUME = readFileSync(RESUME_TEXT_FIXTURE, "utf8");

test.describe("signed in", () => {
  test.use({ storageState: STORAGE_STATE, reducedMotion: "reduce" });

  test("a job, a resume and the code land in the right regions", async ({ page }) => {
    await page.goto(`/report/${CACHED_USER}#job-fit`);
    const section = page.locator('section[aria-labelledby="job-match-heading"]');
    await section.getByLabel("Job description").fill(JD);
    await section.getByRole("button", { name: "Add your resume for a three-way match" }).click();
    await section.getByRole("tab", { name: "Paste text" }).click();
    await section.getByLabel("Resume text").fill(RESUME);
    await section.getByRole("button", { name: "Match job, resume and GitHub" }).click();

    const result = section.getByTestId("three-way-result");
    await expect(result).toBeVisible();
    await expect(result.getByTestId("venn-dot")).toHaveCount(16);
    await expect(result.locator('[data-testid="venn-dot"][data-region="proven"]')).toHaveCount(6);

    // React is on the resume (FinTrack → Fin-Track) and in the code.
    const react = result.getByTestId("three-way-proven").getByTestId("three-way-row").filter({ hasText: "React" }).first();
    await expect(react).toContainText("FinTrack → Fin-Track");
    await expect(react.getByRole("link", { name: "Fin-Track" })).toHaveAttribute("href", `https://github.com/${CACHED_USER}/Fin-Track`);
    // TypeScript is in the code, not on the resume.
    await expect(result.getByTestId("three-way-hidden")).toContainText("TypeScript");
    // Kubernetes is claimed, not shown: it comes with an interview question.
    const kubernetes = result.getByTestId("three-way-unbacked").getByTestId("three-way-row").filter({ hasText: "Kubernetes" });
    await expect(kubernetes.getByTestId("three-way-question")).toContainText("Your resume lists Kubernetes");
    await expect(result.getByTestId("three-way-gap")).toContainText("Rust");
    await expect(result.getByTestId("three-way-score")).toHaveCount(3);
    await expect(result.getByText("Job requirements read by DevPulse keyword rules")).toBeVisible();

    // A dot jumps to its row, by keyboard too.
    await result.getByRole("button", { name: "Kubernetes: Unbacked claim" }).focus();
    await page.keyboard.press("Enter");
    await expect(kubernetes).toBeFocused();

    // Hidden strengths lead into suggested resume lines for the same resume.
    await expect(result.getByTestId("resume-lines")).toBeVisible();

    await result.getByRole("button", { name: "Try another job" }).click();
    await expect(section.getByLabel("Job description")).toHaveValue(JD);
  });

  test("without a resume the job match works as before", async ({ page }) => {
    await page.goto(`/report/${CACHED_USER}#job-fit`);
    const section = page.locator('section[aria-labelledby="job-match-heading"]');
    await section.getByLabel("Job description").fill(JD);
    await section.getByRole("button", { name: "Add your resume for a three-way match" }).click();
    await section.getByRole("button", { name: "Match against this job" }).click();
    await expect(section.getByTestId("required-summary")).toBeVisible();
  });

  test("⌘K opens the resume step", async ({ page }) => {
    await page.goto(`/report/${CACHED_USER}`);
    const palette = page.getByRole("dialog", { name: "Command palette" });
    await expect(async () => {
      await page.keyboard.press("ControlOrMeta+k");
      await expect(palette).toBeVisible({ timeout: 1_000 });
    }).toPass();
    await palette.getByLabel("Search commands").fill("three way");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#job-fit$/);
    await expect(page.getByRole("button", { name: "Add your resume for a three-way match" })).toHaveAttribute("aria-expanded", "true");
  });
});

test.describe("API guards", () => {
  const form = () => ({ username: CACHED_USER, jobDescription: JD, text: RESUME });

  test("visitors get 401", async ({ request }) => {
    const response = await request.post("/api/three-way-match", { multipart: form(), headers: { origin: ORIGIN } });
    expect(response.status()).toBe(401);
  });

  test.describe("signed in", () => {
    test.use({ storageState: STORAGE_STATE });
    test("cross-origin requests are rejected", async ({ request }) => {
      const response = await request.post("/api/three-way-match", { multipart: form(), headers: { origin: "https://evil.example" } });
      expect(response.status()).toBe(403);
    });
    test("a short job description is a 400", async ({ request }) => {
      const response = await request.post("/api/three-way-match", { multipart: { ...form(), jobDescription: "Too short" }, headers: { origin: ORIGIN } });
      expect(response.status()).toBe(400);
    });
  });
});
