import { expect, type Page, test } from "@playwright/test";
import { CACHED_USER, STORAGE_STATE } from "./config";

/** The app shell: every feature reachable from the sidebar, the launcher, the report's tools dock and the phone nav. */

test.use({ reducedMotion: "reduce" });

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  return errors;
}

test.describe("signed in", () => {
  test.use({ storageState: STORAGE_STATE });

  test("the sidebar reaches every workspace page", async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto("/dashboard");
    const sidebar = page.getByRole("complementary", { name: "Sidebar" });
    const nav = sidebar.getByRole("navigation", { name: "Main" });
    for (const [label, path, heading] of [
      ["Compare", "/compare", "Compare two developers"],
      ["Shortlist", "/shortlist", "Rank candidates for a role"],
      ["Resume check", "/resume-check", "Does the code back the resume?"],
      ["Roadmaps", "/roadmap", "Close the gap"],
      ["Trust", "/trust", "Don't trust the score. Try to fool it."],
      ["Dashboard", "/dashboard", "Analyze a developer"],
    ] as const) {
      await nav.getByRole("link", { name: label }).click();
      await expect(page).toHaveURL(path);
      await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
      await expect(nav.getByRole("link", { name: label })).toHaveAttribute("aria-current", "page");
    }
    expect(errors).toEqual([]);
  });

  test("the collapsed sidebar is a centred icon rail with labels, and stays collapsed", async ({ page }) => {
    await page.goto("/roadmap");
    const sidebar = page.getByRole("complementary", { name: "Sidebar" });
    await sidebar.getByRole("button", { name: "Collapse sidebar" }).click();
    await expect(sidebar.getByRole("button", { name: "Expand sidebar" })).toBeVisible();
    const nav = sidebar.getByRole("navigation", { name: "Main" });
    // Every rail item is centred on the same line.
    const centres = await nav.getByRole("link").evaluateAll((links) => links.map((link) => Math.round(link.getBoundingClientRect().left + link.getBoundingClientRect().width / 2)));
    expect(new Set(centres).size).toBe(1);
    // The label shows on hover; the link keeps its accessible name.
    await nav.getByRole("link", { name: "Compare" }).hover();
    await expect(nav.getByText("Compare", { exact: true })).toBeVisible();
    await expect(sidebar.getByRole("button", { name: "Log out" })).toBeVisible();

    await page.reload();
    await expect(sidebar.getByRole("button", { name: "Expand sidebar" })).toBeVisible();
    await sidebar.getByRole("button", { name: "Expand sidebar" }).click();
    await expect(nav.getByRole("link", { name: "Compare" })).toContainText("Compare");
  });

  test("the launcher lists every feature and opens pages", async ({ page }) => {
    await page.goto("/dashboard");
    await page.getByRole("button", { name: "All features" }).click();
    const launcher = page.getByRole("dialog", { name: "All features" });
    await expect(launcher).toBeVisible();
    for (const label of ["Compare", "Shortlist", "Roadmaps", "Code constellation", "Repo X-ray", "Year in code", "Three-way match", "AI Viva", "Profile chat", "Trust"]) {
      await expect(launcher.getByRole("button", { name: new RegExp(`^${label}`) })).toBeVisible();
    }
    await launcher.getByRole("button", { name: /^Roadmaps/ }).click();
    await expect(page).toHaveURL("/roadmap");
  });

  test("the report's tools dock opens report features and links to compare", async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto(`/report/${CACHED_USER}`);
    const dock = page.getByRole("navigation", { name: "Report tools" });
    // The dock waits for the tabs, so it never covers the hero.
    await expect(dock).toBeHidden();
    await page.getByTestId("report-tabs").scrollIntoViewIfNeeded();
    await expect(dock).toBeVisible();

    await dock.getByRole("button", { name: "Three-way match" }).click();
    await expect(page.getByRole("tab", { name: "Job fit" })).toHaveAttribute("aria-selected", "true");

    await dock.getByRole("button", { name: "Ask the profile" }).click();
    await expect(page.getByRole("tab", { name: "Chat" })).toHaveAttribute("aria-selected", "true");

    // The playful extras live in the Showcase tab, not the dock: nothing appears twice.
    await expect(dock.getByRole("button", { name: "Year in code" })).toHaveCount(0);
    // The main project's X-ray isn't seeded and the server can't reach GitHub: answer with the seeded one.
    await page.route("**/api/xray/**", (route) => route.continue({ url: route.request().url().replace(/repo=[^&]*/, "repo=bakery-ai-agent") }));
    await dock.getByRole("button", { name: "Repo X-ray" }).click();
    await expect(page.getByTestId("xray-view").getByTestId("xray-box")).toHaveCount(4);
    await page.keyboard.press("Escape");

    await dock.getByRole("link", { name: `Compare @${CACHED_USER} with…` }).click();
    await expect(page).toHaveURL(`/compare?a=${CACHED_USER}`);
    expect(errors).toEqual([]);
  });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("the bottom nav opens search and every feature", async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "Mobile" });
    await expect(nav).toBeVisible();

    await nav.getByRole("button", { name: "Features" }).click();
    const launcher = page.getByRole("dialog", { name: "All features" });
    await expect(launcher).toBeVisible();
    await launcher.getByRole("button", { name: "Close" }).click();
    await expect(launcher).toBeHidden();

    await nav.getByRole("button", { name: "Search" }).click();
    await expect(page.getByRole("dialog", { name: "Command palette" })).toBeVisible();
    await page.keyboard.press("Escape");

    await nav.getByRole("link", { name: "Trust" }).click();
    await expect(page).toHaveURL("/trust");
    expect(errors).toEqual([]);
  });
});
