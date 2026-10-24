import { expect, type Page, test } from "@playwright/test";
import { CODING, HIRING_WORKSPACE, STORAGE_STATE } from "./config";

const API = `/api/workspaces/${HIRING_WORKSPACE.slug}`;
const BASE = `/w/${HIRING_WORKSPACE.slug}`;

async function newJob(page: Page, baseURL: string, title: string): Promise<string> {
  const response = await page.request.post(`${API}/jobs`, { data: { title, type: "internship", status: "open", rolePreset: "general" }, headers: { Origin: baseURL } });
  return ((await response.json()) as { id: string }).id;
}

test.describe("coding profiles", () => {
  test.use({ storageState: STORAGE_STATE, viewport: { width: 1440, height: 1400 } });

  test("LeetCode and Codeforces evidence on the board and the candidate page", async ({ page, baseURL }) => {
    const jobId = await newJob(page, baseURL!, "SDE Intern (DSA)");
    await page.goto(`${BASE}/jobs/${jobId}`);
    await page.getByLabel("Name", { exact: true }).fill("Competitive Coder");
    // Profile links are accepted and reduced to the handle.
    await page.getByLabel("LeetCode username").fill(`https://leetcode.com/u/${CODING.leetcode}/`);
    await page.getByLabel("Codeforces handle").fill(`codeforces.com/profile/${CODING.codeforces}`);
    await page.getByRole("button", { name: "Add candidate" }).click();

    const card = page.getByTestId("pipeline-card").filter({ hasText: "Competitive Coder" });
    await expect(card.getByTestId("card-dsa")).toHaveText(/^DSA \d+$/);
    await expect(card).toContainText("LeetCode");

    await card.getByRole("link", { name: "Competitive Coder" }).click();
    await expect(page.getByTestId("problem-solving-summary")).toContainText("problem solving, from LeetCode");
    await expect(page.getByTestId("problem-solving-summary")).toContainText("the stronger of the two platforms");

    const leetcode = page.getByTestId("coding-leetcode");
    await expect(leetcode).toContainText("unofficial public data");
    await expect(leetcode).toContainText("1820");
    await expect(leetcode).toContainText("Medium 140");
    await leetcode.getByText(/How the \d+ is calculated/).click();
    await expect(leetcode).toContainText("Topic breadth");
    await expect(leetcode).toContainText("Rating 1820 over 14 contests");

    const codeforces = page.getByTestId("coding-codeforces");
    await expect(codeforces).toContainText("max 1452");
    await expect(codeforces).toContainText("9");
    await expect(codeforces.getByRole("link", { name: new RegExp(CODING.codeforces) })).toHaveAttribute("href", `https://codeforces.com/profile/${CODING.codeforces}`);
  });

  test("a linked profile that hasn't been fetched is offered for collection, and failures are explained", async ({ page, baseURL }) => {
    const jobId = await newJob(page, baseURL!, "Uncollected");
    await page.request.post(`${API}/candidates`, { data: { name: "Not Yet Fetched", leetcodeUsername: CODING.unfetched, jobId }, headers: { Origin: baseURL! } });

    await page.goto(`${BASE}/jobs/${jobId}`);
    await expect(page.getByRole("button", { name: "Collect evidence (1)" })).toBeVisible();
    const card = page.getByTestId("pipeline-card").filter({ hasText: "Not Yet Fetched" });
    await expect(card.getByTestId("card-dsa")).toHaveCount(0);

    await card.getByRole("link", { name: "Not Yet Fetched" }).click();
    await expect(page.getByTestId("problem-solving-summary")).toContainText("Not assessed yet");
    // The e2e server has fetching switched off (CODING_SOURCES_ENABLED=false), so this fails gracefully.
    await page.getByRole("button", { name: "Fetch LeetCode profile" }).click();
    await expect(page.getByTestId("coding-leetcode").getByRole("alert")).toContainText("turned off");
  });

  test("candidates without coding profiles are 'not assessed', never zero", async ({ page, baseURL }) => {
    const created = await page.request.post(`${API}/candidates`, { data: { name: "Builder Only" }, headers: { Origin: baseURL! } });
    const { id } = (await created.json()) as { id: string };
    await page.goto(`${BASE}/candidates/${id}`);
    await expect(page.getByText(/Not assessed\. Add a LeetCode username or Codeforces handle/)).toBeVisible();
  });
});

test.describe("coding profiles API", () => {
  test("requires a session, validates handles, and serves the cache", async ({ request, baseURL, browser }) => {
    const headers = { Origin: baseURL! };
    expect((await request.post("/api/coding-profiles", { data: { platform: "leetcode", handle: CODING.leetcode }, headers })).status()).toBe(401);

    const context = await browser.newContext({ storageState: STORAGE_STATE });
    const cached = await context.request.post("/api/coding-profiles", { data: { platform: "codeforces", handle: CODING.codeforces.toUpperCase() }, headers });
    expect(cached.status()).toBe(200);
    expect(await cached.json()).toMatchObject({ cached: true, facts: { platform: "codeforces", handle: CODING.codeforces } });

    expect((await context.request.post("/api/coding-profiles", { data: { platform: "codeforces", handle: "x" }, headers })).status()).toBe(400);
    expect((await context.request.post("/api/coding-profiles", { data: { platform: "hackerrank", handle: "someone" }, headers })).status()).toBe(400);
    expect((await context.request.post("/api/coding-profiles", { data: { platform: "leetcode", handle: CODING.leetcode }, headers: { Origin: "https://evil.example" } })).status()).toBe(403);
    await context.close();
  });
});
