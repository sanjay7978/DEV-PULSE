import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { CACHED_USER, SECOND_USER, STORAGE_STATE, UNCACHED_USER } from "./config";

const JD = readFileSync("src/lib/__tests__/fixtures/ai-engineer-jd.txt", "utf8");

test.describe("shortlist", () => {
  test.use({ storageState: STORAGE_STATE });

  test("without a job, lists profiles unranked, reports failures, and switches role", async ({ page }) => {
    await page.goto("/shortlist");
    await page.getByLabel("GitHub usernames").fill(`${SECOND_USER}, @${CACHED_USER}\n${UNCACHED_USER} -bad-`);
    await expect(page.getByTestId("parse-summary")).toContainText("3 of 10 profiles");
    await expect(page.getByTestId("parse-summary")).toContainText("ignoring invalid: -bad-");

    await page.getByRole("button", { name: "Analyze 3 profiles" }).click();
    const done = page.locator('tbody tr[data-status="done"]');
    await expect(done).toHaveCount(2);
    // Input order, no ranks, even though the second profile scores higher; the failure goes last.
    await expect(done.first()).toContainText(SECOND_USER);
    await expect(done.first().locator("td").first()).toHaveText("—");
    await expect(page.getByRole("heading", { name: /not ranked/ })).toBeVisible();
    await expect(page.locator("tbody tr").last()).toContainText("temporarily unavailable");
    await expect(page).toHaveURL(new RegExp(`u=${SECOND_USER}%2C${CACHED_USER}%2C${UNCACHED_USER}`));

    await page.getByRole("radio", { name: "Frontend" }).click();
    await expect(page.getByRole("columnheader", { name: "Frontend score" })).toBeVisible();
    await expect(page).toHaveURL(/role=frontend/);
  });

  test("ranks by job fit and exports CSV", async ({ page }) => {
    await page.goto("/shortlist");
    await page.getByLabel("GitHub usernames").fill(`${SECOND_USER} ${CACHED_USER}`);
    await page.getByRole("textbox", { name: "Job description" }).fill(JD);
    await page.getByRole("button", { name: "Rank 2 profiles" }).click();

    await expect(page.getByRole("columnheader", { name: "Job fit" })).toBeVisible();
    await expect(page.getByTestId("fit")).toHaveCount(2);
    await expect(page.getByText("Requirements extracted by keyword rules (no AI)")).toBeVisible();

    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download CSV" }).click()]);
    expect(download.suggestedFilename()).toMatch(/^devpulse-shortlist-\d{4}-\d{2}-\d{2}\.csv$/);
    const csv = readFileSync((await download.path())!, "utf8");
    const lines = csv.replace(/^﻿/, "").trim().split("\r\n");
    expect(lines[0]).toBe("Rank,Username,Name,Job fit,Required skills demonstrated,Required gaps,Profile score (not used to rank),Top technologies,Report,Status");
    expect(lines).toHaveLength(3);
    // Both show the same evidence for this job, so they share a rank although their profile scores differ.
    expect(lines[1]).toMatch(new RegExp(`^1,${SECOND_USER},`));
    expect(lines[2]).toMatch(new RegExp(`^1,${CACHED_USER},`));
    expect(lines[2]).toContain(`/report/${CACHED_USER},analyzed`);
  });

  test("re-opens a shortlist from its URL", async ({ page }) => {
    await page.goto(`/shortlist?u=${CACHED_USER},${SECOND_USER}&role=backend`);
    await expect(page.locator('tbody tr[data-status="done"]')).toHaveCount(2);
    await expect(page.getByRole("radio", { name: "Backend" })).toHaveAttribute("aria-checked", "true");
  });
});

test.describe("job requirements API", () => {
  test("requires a session", async ({ request, baseURL }) => {
    const response = await request.post("/api/job-requirements", { data: { jobDescription: "x".repeat(80) }, headers: { Origin: baseURL! } });
    expect(response.status()).toBe(401);
  });

  test.describe("signed in", () => {
    test.use({ storageState: STORAGE_STATE });
    test("validates and extracts", async ({ request, baseURL }) => {
      const tooShort = await request.post("/api/job-requirements", { data: { jobDescription: "React" }, headers: { Origin: baseURL! } });
      expect(tooShort.status()).toBe(400);
      const ok = await request.post("/api/job-requirements", { data: { jobDescription: JD }, headers: { Origin: baseURL! } });
      expect(ok.status()).toBe(200);
      const body = await ok.json();
      expect(body.source).toBe("rules");
      expect(body.requirements.map((item: { name: string }) => item.name)).toContain("PostgreSQL");
    });
  });
});
