import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { CACHED_USER, FOREIGN_IDS, HIRING_WORKSPACE, OUTSIDER_STORAGE_STATE, SECOND_USER, STORAGE_STATE } from "./config";

const JD = readFileSync("src/lib/__tests__/fixtures/ai-engineer-jd.txt", "utf8");
const BASE = `/w/${HIRING_WORKSPACE.slug}`;

const column = (page: Page, stage: string) => page.locator(`section[data-stage="${stage}"]`);
const card = (page: Page, name: string) => page.getByTestId("pipeline-card").filter({ has: page.getByRole("link", { name, exact: true }) });

/** A real mouse drag with intermediate moves, as a person would do it (Chromium needs them to start a native drag). */
async function dragCard(page: Page, name: string, stage: string) {
  const from = await card(page, name).boundingBox();
  const to = await column(page, stage).boundingBox();
  if (!from || !to) throw new Error("card or column not visible");
  await page.mouse.move(from.x + from.width / 2, from.y + 20);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2 + 10, from.y + 30, { steps: 5 });
  await page.mouse.move(to.x + to.width / 2, to.y + 80, { steps: 15 });
  await page.mouse.up();
}

async function createJob(page: Page, baseURL: string, title: string, description?: string, slug = HIRING_WORKSPACE.slug): Promise<string> {
  const response = await page.request.post(`/api/workspaces/${slug}/jobs`, {
    data: { title, type: "internship", status: "open", rolePreset: "general", ...(description ? { description } : {}) },
    headers: { Origin: baseURL },
  });
  expect(response.status()).toBe(201);
  return ((await response.json()) as { id: string }).id;
}

test.describe("hiring pipeline", () => {
  // Tall enough that the whole board fits: a drag that scrolls mid-gesture picks up the wrong card.
  test.use({ storageState: STORAGE_STATE, viewport: { width: 1440, height: 1400 } });

  test("create a job, add students, see score and fit, and move them through the pipeline", async ({ page }) => {
    await page.goto(BASE);
    await page.getByRole("link", { name: "New job" }).first().click();
    await page.getByLabel("Title").fill("AI Engineer Intern");
    await page.getByLabel("Type").selectOption("internship");
    await page.getByLabel(/Job description/).fill(JD);
    await page.getByRole("button", { name: "Create job" }).click();

    await expect(page).toHaveURL(new RegExp(`${BASE}/jobs/[a-z0-9]+$`));
    await expect(page.getByRole("heading", { name: "AI Engineer Intern" })).toBeVisible();
    await expect(page.getByTestId("job-requirements")).toContainText("read by keyword rules, no AI");

    // No cards yet, so the add form starts open.
    await page.getByLabel("Name", { exact: true }).fill("Sanjay R");
    await page.getByLabel("GitHub username").fill(`github.com/${CACHED_USER}`);
    await page.getByLabel("College").fill("Anna University");
    await page.getByRole("button", { name: "Add candidate" }).click();
    await expect(page.getByRole("status")).toContainText("Added Sanjay R");
    await expect(card(page, "Sanjay R")).toBeVisible();

    await page.getByLabel("Name", { exact: true }).fill("Fixture Dev");
    await page.getByLabel("GitHub username").fill(SECOND_USER);
    await page.getByRole("button", { name: "Add candidate" }).click();
    await expect(card(page, "Fixture Dev")).toBeVisible();

    await page.getByLabel("Name", { exact: true }).fill("No Github Yet");
    await page.getByLabel("GitHub username").fill("");
    await page.getByRole("button", { name: "Add candidate" }).click();
    await expect(card(page, "No Github Yet")).toContainText("No GitHub added");

    // Cached reports show the score and the job fit straight away.
    await expect(card(page, "Sanjay R")).toContainText("/100");
    await expect(card(page, "Sanjay R").getByTestId("card-fit")).toContainText(/Fit \d+ · \d+\/\d+/);
    await expect(column(page, "applied").getByTestId("pipeline-card")).toHaveCount(3);

    // Keyboard path: the "Move to" menu.
    await card(page, "Sanjay R").getByLabel("Move Sanjay R to").selectOption("interview");
    await expect(column(page, "interview").getByTestId("pipeline-card")).toHaveCount(1);

    // Mouse path: drag and drop.
    await dragCard(page, "Fixture Dev", "screened");
    await expect(column(page, "screened")).toContainText("Fixture Dev");

    // Rejecting asks for an optional reason.
    page.once("dialog", (dialog) => void dialog.accept("Graduating after the start date"));
    await card(page, "No Github Yet").getByLabel("Move No Github Yet to").selectOption("rejected");
    await expect(column(page, "rejected")).toContainText("Reason: Graduating after the start date");

    // Everything persisted.
    await page.reload();
    await expect(column(page, "interview")).toContainText("Sanjay R");
    await expect(column(page, "screened")).toContainText("Fixture Dev");
    await expect(column(page, "rejected")).toContainText("No Github Yet");
    await expect(page.getByTestId("activity-item").first()).toContainText("moved No Github Yet from Applied to Rejected (Graduating after the start date)");

    // The jobs list summarizes the pipeline.
    await page.getByRole("link", { name: "All jobs" }).click();
    await expect(page.getByRole("link", { name: /AI Engineer Intern/ })).toContainText("3 candidates");
  });

  test("candidate profile: GitHub report, notes, details, and jobs", async ({ page, baseURL }) => {
    // A fresh workspace, so this GitHub username isn't already a candidate from another test.
    const workspace = await page.request.post("/api/workspaces", { data: { name: "Profile Team" }, headers: { Origin: baseURL! } });
    const { slug } = (await workspace.json()) as { slug: string };
    const base = `/w/${slug}`;
    const jobId = await createJob(page, baseURL!, "Backend Intern", undefined, slug);
    await page.request.post(`/api/workspaces/${slug}/candidates`, {
      data: { name: "Profile Person", githubUsername: CACHED_USER, jobId },
      headers: { Origin: baseURL! },
    });

    await page.goto(`${base}/jobs/${jobId}`);
    await card(page, "Profile Person").getByRole("link", { name: "Profile Person" }).click();
    await expect(page.getByRole("heading", { level: 2, name: "Profile Person" })).toBeVisible();
    // The stored GitHub report renders in full.
    await expect(page.getByRole("heading", { name: "GitHub evidence" })).toBeVisible();
    await expect(page.getByRole("meter", { name: "Developer Intelligence Score" })).toBeVisible();

    await page.getByLabel("New note").fill("Strong on graphs.\nAsk about system design next.");
    await page.getByRole("button", { name: "Add note" }).click();
    await expect(page.getByTestId("note")).toContainText("Ask about system design next.");

    await page.getByRole("button", { name: "Edit" }).click();
    await page.getByLabel("College").fill("IIT Madras");
    await page.getByLabel("Graduation year").fill("2027");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("IIT Madras")).toBeVisible();
    await expect(page.getByText("2027", { exact: true })).toBeVisible();

    await page.getByLabel("Stage in Backend Intern").selectOption("offer");
    await expect(page.getByLabel("Stage in Backend Intern")).toHaveValue("offer");
    await expect(page.getByTestId("activity-item").first()).toContainText("to Offer");
    await page.reload();
    await expect(page.getByLabel("Stage in Backend Intern")).toHaveValue("offer");

    // The same GitHub username in any spelling reuses the candidate instead of duplicating them.
    await page.goto(`${base}/candidates`);
    await page.getByRole("button", { name: "Add a candidate" }).click();
    await page.getByLabel("Name", { exact: true }).fill("Duplicate Attempt");
    await page.getByLabel("GitHub username").fill(`@${CACHED_USER.toUpperCase()}`);
    await page.getByRole("button", { name: "Add candidate" }).click();
    await expect(page.getByRole("status")).toContainText("already in this workspace");
    await page.getByLabel("Search candidates").fill("iit madras");
    await page.getByRole("button", { name: "Search" }).click();
    await expect(page.getByTestId("candidate-row")).toHaveCount(1);
    await expect(page.getByTestId("candidate-row")).toContainText("Backend Intern: Offer");
  });

  test("an admin deletes a candidate for good", async ({ page, baseURL }) => {
    const created = await page.request.post(`/api/workspaces/${HIRING_WORKSPACE.slug}/candidates`, { data: { name: "Delete Me" }, headers: { Origin: baseURL! } });
    const { id } = (await created.json()) as { id: string };
    page.on("dialog", (dialog) => void dialog.accept());
    await page.goto(`${BASE}/candidates/${id}`);
    await page.getByRole("button", { name: "Edit" }).click();
    await page.getByRole("button", { name: "Delete candidate" }).click();
    await expect(page).toHaveURL(new RegExp(`${BASE}/candidates$`));
    await expect(page.getByRole("link", { name: "Delete Me" })).toHaveCount(0);
    expect((await page.goto(`${BASE}/candidates/${id}`))?.status()).toBe(404);
  });

  test("a shortlist goes straight into a job", async ({ page, baseURL }) => {
    const jobId = await createJob(page, baseURL!, "Shortlist Target");
    await page.goto(`/shortlist?u=${CACHED_USER},${SECOND_USER}`);
    await expect(page.locator('tbody tr[data-status="done"]')).toHaveCount(2);
    await page.getByLabel(/Add the 2 analyzed to/).selectOption(jobId);
    await page.getByRole("button", { name: "Add to job" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Shortlist Target" })).toContainText("Added 2 to Shortlist Target");
    await page.getByRole("link", { name: "Open the board" }).click();
    await expect(column(page, "applied").getByTestId("pipeline-card")).toHaveCount(2);

    // Importing again doesn't duplicate anyone.
    const again = await page.request.post(`/api/workspaces/${HIRING_WORKSPACE.slug}/jobs/${jobId}/import`, {
      data: { usernames: [CACHED_USER, SECOND_USER] },
      headers: { Origin: baseURL! },
    });
    expect(await again.json()).toEqual({ added: 0, alreadyInJob: 2 });
  });
});

test.describe("hiring isolation", () => {
  test("ids from another workspace are never reachable", async ({ browser, baseURL }) => {
    const context = await browser.newContext({ storageState: STORAGE_STATE });
    const headers = { Origin: baseURL! };
    const own = await context.request.post(`/api/workspaces/${HIRING_WORKSPACE.slug}/candidates`, { data: { name: "Mine" }, headers });
    const { id: ownCandidate } = (await own.json()) as { id: string };

    // Through my own workspace's routes, with the other workspace's ids.
    const checks = [
      context.request.post(`/api/workspaces/${HIRING_WORKSPACE.slug}/jobs/${FOREIGN_IDS.job}/applications`, { data: { candidateId: ownCandidate }, headers }),
      context.request.patch(`/api/workspaces/${HIRING_WORKSPACE.slug}/applications/${FOREIGN_IDS.application}`, { data: { stage: "hired" }, headers }),
      context.request.patch(`/api/workspaces/${HIRING_WORKSPACE.slug}/candidates/${FOREIGN_IDS.candidate}`, { data: { name: "Renamed" }, headers }),
      context.request.post(`/api/workspaces/${HIRING_WORKSPACE.slug}/candidates/${FOREIGN_IDS.candidate}/notes`, { data: { body: "hi" }, headers }),
      context.request.post(`/api/workspaces/${HIRING_WORKSPACE.slug}/candidates`, { data: { name: "Sneaky", jobId: FOREIGN_IDS.job }, headers }),
      context.request.delete(`/api/workspaces/${HIRING_WORKSPACE.slug}/jobs/${FOREIGN_IDS.job}`, { headers }),
    ];
    for (const response of await Promise.all(checks)) expect(response.status()).toBe(404);

    const page = await context.newPage();
    expect((await page.goto(`${BASE}/jobs/${FOREIGN_IDS.job}`))?.status()).toBe(404);
    expect((await page.goto(`${BASE}/candidates/${FOREIGN_IDS.candidate}`))?.status()).toBe(404);
    await context.close();

    // And the outsider can't touch my workspace at all.
    const outsider = await browser.newContext({ storageState: OUTSIDER_STORAGE_STATE });
    const response = await outsider.request.post(`/api/workspaces/${HIRING_WORKSPACE.slug}/candidates`, { data: { name: "Intruder" }, headers });
    expect(response.status()).toBe(404);
    await outsider.close();
  });

  test("hiring APIs validate input", async ({ browser, baseURL }) => {
    const context = await browser.newContext({ storageState: STORAGE_STATE });
    const headers = { Origin: baseURL! };
    const badJob = await context.request.post(`/api/workspaces/${HIRING_WORKSPACE.slug}/jobs`, { data: { title: "X", type: "internship", status: "open", rolePreset: "general" }, headers });
    expect(badJob.status()).toBe(400);
    const badEmail = await context.request.post(`/api/workspaces/${HIRING_WORKSPACE.slug}/candidates`, { data: { name: "A", email: "nope" }, headers });
    expect(badEmail.status()).toBe(400);
    const crossOrigin = await context.request.post(`/api/workspaces/${HIRING_WORKSPACE.slug}/candidates`, { data: { name: "A" }, headers: { Origin: "https://evil.example" } });
    expect(crossOrigin.status()).toBe(403);
    await context.close();
  });
});
