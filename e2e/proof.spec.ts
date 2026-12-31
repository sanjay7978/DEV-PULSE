import { expect, test } from "@playwright/test";
import { CACHED_USER, E2E_PORT, STORAGE_STATE } from "./config";

/**
 * "Show me the code". Proofs for React in Notes-Keeper and the tests in
 * kernel-log-root-cause-analyzer are seeded by global-setup; the server has
 * no GitHub token, so any other proof shows the "unavailable" state.
 */

const ORIGIN = `http://localhost:${E2E_PORT}`;

test.describe("signed out", () => {
  test("a skill opens the drawer with the exact line that proves it", async ({ page }) => {
    await page.goto(`/report/${CACHED_USER}#skills`);
    const button = page.getByRole("button", { name: "Show the code that proves React" });
    await button.click();

    const drawer = page.getByRole("dialog", { name: /React in Notes-Keeper/ });
    await expect(drawer).toBeVisible();
    await expect(drawer.getByRole("tab", { name: "Notes-Keeper" })).toHaveAttribute("aria-selected", "true");
    const snippet = drawer.getByTestId("proof-snippet");
    await expect(snippet).toContainText("package.json");
    await expect(snippet.locator("[data-hit]")).toHaveCount(1);
    await expect(snippet.locator("[data-hit]")).toContainText('"react": "^17.0.2"');
    await expect(drawer.getByTestId("proof-reason")).toHaveText('package.json lists "react" as a dependency.');
    await expect(snippet.getByRole("link", { name: /GitHub/ })).toHaveAttribute("href", /\/Notes-Keeper\/blob\/e2e0c0ffee[0-9a-f]+\/package\.json#L7$/);
    await expect(drawer.getByTestId("proof-explanation")).toContainText("Sign in");
    await expect(page).toHaveURL(/#proof=Notes-Keeper:/);

    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
    await expect(button).toBeFocused();
    await expect(page).toHaveURL(/#skills$/);
  });

  test("a #proof= link opens the drawer, with the cached explanation", async ({ page }) => {
    await page.goto(`/report/${CACHED_USER}#proof=kernel-log-root-cause-analyzer:tests`);
    const drawer = page.getByRole("dialog", { name: /Automated tests in kernel-log-root-cause-analyzer/ });
    await expect(drawer).toBeVisible();
    await expect(drawer.getByTestId("proof-snippet").first()).toContainText("tests/");
    await expect(drawer.getByTestId("proof-snippet").nth(1).locator("[data-hit]")).toHaveCount(2);
    await expect(drawer.getByTestId("proof-explanation-text")).toContainText("check that it reports the memory subsystem");
  });

  test("a project's proofs switch with the keyboard, and a proof GitHub can't serve says so", async ({ page }) => {
    await page.goto(`/report/${CACHED_USER}#projects`);
    await page.locator("#project-kernel-log-root-cause-analyzer").getByRole("button", { name: "Show me the code" }).click();
    const drawer = page.getByTestId("proof-drawer");
    const tabs = drawer.getByRole("tab");
    await expect(tabs).toHaveText(["pytest", "Automated tests"]);
    // Not seeded, and the e2e server can't reach GitHub.
    await expect(drawer.getByRole("alert")).toBeVisible();

    await tabs.first().focus();
    await page.keyboard.press("ArrowRight");
    await expect(drawer.getByRole("tab", { name: "Automated tests" })).toHaveAttribute("aria-selected", "true");
    await expect(drawer.getByTestId("proof-snippet").first()).toContainText("test_analyzer.py");
  });

  test("score evidence rows and strengths have proof buttons; the landing demo doesn't", async ({ page }) => {
    await page.goto(`/report/${CACHED_USER}`);
    await page.getByTestId("score-breakdown").getByText("Engineering practices").click();
    await expect(page.getByRole("button", { name: /Show the code that proves Automated tests in/ }).first()).toBeAttached();
    await expect(page.getByRole("button", { name: /^Show the code in / }).first()).toBeAttached();

    await page.goto("/");
    await expect(page.locator("#sample")).toBeVisible();
    await expect(page.locator("#sample").getByTestId("proof-button")).toHaveCount(0);
  });

  test("the proof API only reads claims the report makes", async ({ request }) => {
    const proof = (query: string) => request.get(`/api/proof/${CACHED_USER}?${query}`);
    const ok = await proof("repo=Notes-Keeper&claim=tech:React");
    expect(ok.status()).toBe(200);
    expect(await ok.json()).toMatchObject({ repo: "Notes-Keeper", claim: "tech:React", found: true });

    const other = await proof("repo=someone-elses-repo&claim=tests");
    expect(other.status()).toBe(404);
    expect((await other.json()).error.code).toBe("PROOF_NOT_FOUND");
    expect((await proof("repo=Notes-Keeper&claim=tech:PostgreSQL")).status()).toBe(400);
    expect((await proof("repo=Notes-Keeper&claim=tech:LeftPad")).status()).toBe(400);
    expect((await proof("repo=../../etc&claim=tests")).status()).toBe(400);
    expect((await request.get(`/api/proof/not-in-cache?repo=x&claim=tests`)).status()).toBe(404);

    const explain = await request.post(`/api/proof/${CACHED_USER}/explain`, { headers: { Origin: ORIGIN }, data: { repo: "Notes-Keeper", claim: "tech:React" } });
    expect(explain.status()).toBe(401);
  });
});

test.describe("signed in", () => {
  test.use({ storageState: STORAGE_STATE });

  test("asking for an explanation without an AI key explains that it's unavailable", async ({ page }) => {
    await page.goto(`/report/${CACHED_USER}#proof=Notes-Keeper:tech%3AReact`);
    const drawer = page.getByRole("dialog", { name: /React in Notes-Keeper/ });
    await drawer.getByRole("button", { name: "Explain this code" }).click();
    await expect(drawer.getByTestId("proof-explanation")).toContainText("AI explanations aren't available right now");
  });

  test("the cached explanation is returned without another AI call", async ({ request }) => {
    const response = await request.post(`/api/proof/${CACHED_USER}/explain`, {
      headers: { Origin: ORIGIN },
      data: { repo: "kernel-log-root-cause-analyzer", claim: "tests" },
    });
    expect(response.status()).toBe(200);
    expect(await response.json()).toMatchObject({ status: "ok", explanation: { source: "gemini" } });
  });
});
