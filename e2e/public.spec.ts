import { expect, test } from "@playwright/test";
import { CACHED_USER } from "./config";

test.describe("signed out", () => {
  test("landing page shows the static sample report", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Read a GitHub profile");
    await expect(page.getByRole("link", { name: /Sign in with Google/ })).toHaveAttribute("href", "/api/auth/login");

    const sample = page.locator("#sample");
    await expect(sample.getByRole("meter", { name: "Developer Intelligence Score" })).toBeVisible();
    await expect(sample.getByRole("radiogroup", { name: "Score for role" })).toBeVisible();
    await expect(sample.getByRole("heading", { name: "Next steps to strengthen this profile" })).toBeVisible();
    await expect(sample.getByRole("heading", { name: /Add descriptions and topics/ })).toBeVisible();
  });

  test("theme toggle switches and persists the theme", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/");
    await expect(page.locator("html")).not.toHaveClass(/dark/);
    await page.getByRole("button", { name: "Switch to dark theme" }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await page.reload();
    await expect(page.locator("html")).toHaveClass(/dark/);
  });

  test("protected pages redirect to the landing page", async ({ page }) => {
    for (const path of ["/dashboard", "/compare"]) {
      await page.goto(path);
      await expect(page).toHaveURL("/");
    }
  });

  test("auth errors from the OAuth callback are explained", async ({ page }) => {
    await page.goto("/?error=auth_state_mismatch");
    await expect(page.getByText("Your sign-in session expired or was tampered with")).toBeVisible();
  });

  test("a shared report is public and not indexed", async ({ page }) => {
    await page.goto(`/report/${CACHED_USER}`);
    await expect(page.getByRole("meter", { name: "Developer Intelligence Score" })).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    // Interview questions need a session.
    await expect(page.getByRole("button", { name: "Generate interview questions" })).toHaveCount(0);
    // Signed-in tools are locked tabs that explain themselves and offer sign-in.
    await page.getByRole("tab", { name: /Job fit/ }).click();
    const prompt = page.getByRole("tabpanel", { name: /Job fit/ }).getByTestId("sign-in-prompt");
    await expect(prompt).toContainText("Match this profile against a job");
    await expect(prompt.getByRole("link")).toHaveAttribute("href", "/api/auth/login");
  });

  test("a shared report shows score history and what changed", async ({ page }) => {
    await page.goto(`/report/${CACHED_USER}`);
    const history = page.getByTestId("score-history");
    await expect(history.getByTestId("score-history-headline")).toHaveText(/^Up 8 since /);
    await expect(history.getByRole("img", { name: /^Score history: / })).toBeVisible();
    const changes = history.getByRole("list", { name: "What changed" });
    await expect(changes).toContainText("Repository quality +5");
    await expect(changes).toContainText("+ Tailwind CSS (code-backed)");
    await expect(changes).toContainText("+2 original repos");
  });

  test("the landing demo has no score history", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("#sample").getByRole("heading", { name: "Next steps to strengthen this profile" })).toBeVisible();
    await expect(page.getByTestId("score-history")).toHaveCount(0);
  });

  test("a report nobody has generated yet says so", async ({ page }) => {
    await page.goto("/report/nobody-analyzed-this");
    await expect(page.getByText("No report yet")).toBeVisible();
  });

  test("unknown routes render the 404 page", async ({ page }) => {
    const response = await page.goto("/definitely/not/here");
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  });

  test("the hero leads with three headline numbers", async ({ page }) => {
    await page.goto(`/report/${CACHED_USER}`);
    const facts = page.getByTestId("headline-facts");
    await expect(facts).toContainText("Original repos");
    await expect(facts).toContainText("Top language");
    await expect(facts).toContainText(/Active weeks this year\s*\d+\s*\/ 52/);
    await expect(page.getByTestId("repo-counts")).toContainText("public repos");
  });

  test("a shared link opens straight to a tab", async ({ page }) => {
    await page.goto(`/report/${CACHED_USER}#projects`);
    await expect(page.getByRole("tab", { name: "Projects" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("project-card").first()).toBeVisible();
  });

  test("the landing search opens a public report, and motion respects reduced-motion", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await expect(page.locator("h1")).toHaveCSS("opacity", "1");
    await page.getByRole("search", { name: "Analyze a GitHub profile" }).getByLabel("GitHub username").fill(`https://github.com/${CACHED_USER}`);
    await page.getByRole("button", { name: /Open report/ }).click();
    await expect(page).toHaveURL(new RegExp(`/report/${CACHED_USER}$`));
    await expect(page.getByRole("meter", { name: "Developer Intelligence Score" })).toBeVisible();
  });
});
