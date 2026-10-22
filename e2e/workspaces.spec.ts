import { expect, test } from "@playwright/test";
import { OUTSIDER_NAME, OUTSIDER_STORAGE_STATE, OUTSIDER_WORKSPACE, SEEDED_INVITE_TOKEN, STORAGE_STATE } from "./config";

test.describe("workspaces", () => {
  test.use({ storageState: STORAGE_STATE });

  test("create a workspace, invite a teammate, change their role, and remove them", async ({ page, browser }) => {
    page.on("dialog", (dialog) => void dialog.accept());

    await page.goto("/w");
    await page.getByLabel("Workspace name").fill("Acme Hiring");
    await page.getByRole("button", { name: "Create workspace" }).click();
    await expect(page).toHaveURL(/\/w\/acme-hiring$/);
    await expect(page.getByRole("heading", { level: 1, name: "Acme Hiring" })).toBeVisible();

    await page.getByRole("link", { name: "Settings" }).click();
    await expect(page.getByTestId("member-row")).toHaveCount(1);
    await page.getByRole("button", { name: "Create invite link" }).click();
    const inviteUrl = await page.getByRole("textbox", { name: "Invite link" }).inputValue();
    expect(inviteUrl).toMatch(/\/invite\/[A-Za-z0-9_-]{43}$/);
    await expect(page.getByTestId("invite-row")).toHaveCount(1);

    // The outsider joins through the link.
    const outsiderContext = await browser.newContext({ storageState: OUTSIDER_STORAGE_STATE });
    const outsider = await outsiderContext.newPage();
    await outsider.goto(inviteUrl);
    await expect(outsider.getByRole("heading", { name: "Acme Hiring" })).toBeVisible();
    await outsider.getByRole("button", { name: "Join Acme Hiring" }).click();
    await expect(outsider).toHaveURL(/\/w\/acme-hiring$/);
    await expect(outsider.getByText("Member", { exact: true })).toBeVisible();

    // The link worked once.
    await outsider.goto(inviteUrl);
    await expect(outsider.getByRole("heading", { name: "This invite link doesn't work" })).toBeVisible();

    await page.reload();
    await expect(page.getByTestId("member-row")).toHaveCount(2);
    await expect(page.getByTestId("invite-row")).toHaveCount(0);
    await page.getByLabel(`Role for ${OUTSIDER_NAME}`).selectOption("admin");
    await expect(page.getByLabel(`Role for ${OUTSIDER_NAME}`)).toHaveValue("admin");
    await page.reload();
    await expect(page.getByLabel(`Role for ${OUTSIDER_NAME}`)).toHaveValue("admin");

    await page.getByTestId("member-row").filter({ hasText: OUTSIDER_NAME }).getByRole("button", { name: "Remove" }).click();
    await expect(page.getByTestId("member-row")).toHaveCount(1);

    await outsider.goto("/w/acme-hiring");
    await expect(outsider.getByRole("heading", { name: "Page not found" })).toBeVisible();
    await outsiderContext.close();
  });

  test("other workspaces are invisible: pages and APIs return 404", async ({ page, baseURL }) => {
    const response = await page.goto(`/w/${OUTSIDER_WORKSPACE.slug}`);
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();

    const headers = { Origin: baseURL! };
    const rename = await page.request.patch(`/api/workspaces/${OUTSIDER_WORKSPACE.slug}`, { data: { name: "Hijacked" }, headers });
    expect(rename.status()).toBe(404);
    const invite = await page.request.post(`/api/workspaces/${OUTSIDER_WORKSPACE.slug}/invites`, { data: { role: "member" }, headers });
    expect(invite.status()).toBe(404);
    const missing = await page.request.patch("/api/workspaces/does-not-exist", { data: { name: "Anything" }, headers });
    expect(missing.status()).toBe(404);
  });

  test("an owner deletes a workspace after typing its address", async ({ page, baseURL }) => {
    const created = await page.request.post("/api/workspaces", { data: { name: "Temp Space" }, headers: { Origin: baseURL! } });
    expect(created.status()).toBe(201);
    const { slug } = (await created.json()) as { slug: string };

    await page.goto(`/w/${slug}/settings`);
    const remove = page.getByRole("button", { name: "Delete workspace" });
    await expect(remove).toBeDisabled();
    await page.getByLabel(/to confirm/).fill(slug);
    await remove.click();
    await expect(page).toHaveURL(/\/w$/);
    await expect(page.getByRole("link", { name: /Temp Space/ })).toHaveCount(0);
  });

  test("a sole owner can't leave or demote themselves", async ({ page, baseURL }) => {
    const created = await page.request.post("/api/workspaces", { data: { name: "Solo Team" }, headers: { Origin: baseURL! } });
    const { slug } = (await created.json()) as { slug: string };
    await page.goto(`/w/${slug}/settings`);
    const self = page.getByTestId("member-row").filter({ hasText: "(you)" });
    await expect(self).toContainText("Owner");
    await expect(self.getByRole("button", { name: "Leave" })).toHaveCount(0);
    await expect(self.getByRole("combobox")).toHaveCount(0);
  });
});

test.describe("invite page", () => {
  test("signed-out visitors are sent to sign-in and back", async ({ page }) => {
    await page.goto(`/invite/${SEEDED_INVITE_TOKEN}`);
    await expect(page.getByRole("heading", { name: OUTSIDER_WORKSPACE.name })).toBeVisible();
    const signIn = page.getByRole("link", { name: "Sign in with Google to join" });
    await expect(signIn).toHaveAttribute("href", `/api/auth/login?next=${encodeURIComponent(`/invite/${SEEDED_INVITE_TOKEN}`)}`);
  });

  test("unknown tokens get a friendly dead end", async ({ page }) => {
    await page.goto(`/invite/${"x".repeat(43)}`);
    await expect(page.getByRole("heading", { name: "This invite link doesn't work" })).toBeVisible();
  });
});

test.describe("workspace API", () => {
  test("requires a session and the same origin, and validates input", async ({ request, baseURL, browser }) => {
    const signedOut = await request.post("/api/workspaces", { data: { name: "Nope" }, headers: { Origin: baseURL! } });
    expect(signedOut.status()).toBe(401);

    const context = await browser.newContext({ storageState: STORAGE_STATE });
    const crossOrigin = await context.request.post("/api/workspaces", { data: { name: "Nope" }, headers: { Origin: "https://evil.example" } });
    expect(crossOrigin.status()).toBe(403);
    const tooShort = await context.request.post("/api/workspaces", { data: { name: " a " }, headers: { Origin: baseURL! } });
    expect(tooShort.status()).toBe(400);
    const accept = await context.request.post("/api/invites/accept", { data: { token: "not-a-token" }, headers: { Origin: baseURL! } });
    expect(accept.status()).toBe(400);
    await context.close();
  });
});
