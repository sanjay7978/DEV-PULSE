import { expect, test } from "@playwright/test";
import { CACHED_USER } from "./config";

/** The report's Profile / Hire / Learn / Share modes: each shows only its own tabs, and deep links pick the mode. */

test.use({ reducedMotion: "reduce" });

const tab = (page: import("@playwright/test").Page, name: string) => page.getByRole("tab", { name: new RegExp(`^${name}`) });
const mode = (page: import("@playwright/test").Page, name: string) => page.getByTestId("report-modes").getByRole("radio", { name });

test("the report opens on Profile with the overview, and the other modes' tabs are not offered", async ({ page }) => {
  await page.goto(`/report/${CACHED_USER}`);
  await expect(mode(page, "Profile")).toHaveAttribute("aria-checked", "true");
  await expect(tab(page, "Overview")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tabpanel", { name: "Overview" })).toBeVisible();
  for (const name of ["Skills", "Projects"]) await expect(tab(page, name)).toBeVisible();
  for (const name of ["Job fit", "Resume", "Code", "Interview", "Roadmap", "Chat", "Showcase"]) await expect(tab(page, name)).toHaveCount(0);
});

test("Hire holds only the job and resume tools", async ({ page }) => {
  await page.goto(`/report/${CACHED_USER}`);
  await mode(page, "Hire").click();
  await expect(tab(page, "Job fit")).toHaveAttribute("aria-selected", "true");
  await expect(tab(page, "Resume")).toBeVisible();
  for (const name of ["Overview", "Skills", "Projects"]) await expect(tab(page, name)).toHaveCount(0);
});

test("Learn shows its tabs and opens Code", async ({ page }) => {
  await page.goto(`/report/${CACHED_USER}`);
  await mode(page, "Learn").click();
  await expect(mode(page, "Learn")).toHaveAttribute("aria-checked", "true");
  await expect(tab(page, "Code")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tabpanel", { name: "Code" })).toBeVisible();
  for (const name of ["Interview", "Roadmap", "Chat"]) await expect(tab(page, name)).toBeVisible();
  await expect(tab(page, "Overview")).toHaveCount(0);
});

test("a deep link to a tab opens its mode", async ({ page }) => {
  await page.goto(`/report/${CACHED_USER}#showcase`);
  await expect(mode(page, "Share")).toHaveAttribute("aria-checked", "true");
  await expect(tab(page, "Showcase")).toHaveAttribute("aria-selected", "true");
  await expect(tab(page, "Overview")).toHaveCount(0);
});

test("links to retired pages and tabs still land somewhere useful", async ({ page, request }) => {
  for (const [from, to] of [
    [`/report/${CACHED_USER}/symphony`, `/report/${CACHED_USER}`],
    [`/report/${CACHED_USER}/roast?mode=toast&n=2`, `/report/${CACHED_USER}?mode=toast&n=2`],
    ["/versus/alice/bob", "/compare?a=alice&b=bob"],
    ["/versus?a=alice", "/compare?a=alice"],
  ]) {
    const response = await request.get(from, { maxRedirects: 0 });
    expect(response.status(), from).toBe(307);
    expect(response.headers().location, from).toBe(to);
  }
  await page.goto(`/report/${CACHED_USER}#achievements`);
  await expect(tab(page, "Showcase")).toHaveAttribute("aria-selected", "true");
});

test("Share → Showcase has the Year in code card, and its link goes to every year", async ({ page }) => {
  await page.goto(`/report/${CACHED_USER}`);
  await mode(page, "Share").click();
  await expect(tab(page, "Showcase")).toHaveAttribute("aria-selected", "true");
  const panel = page.getByRole("tabpanel", { name: "Showcase" });
  await expect(panel.getByTestId("wrapped-button")).toHaveText("Year in code");
  await expect(panel.getByTestId("story-button")).toHaveAttribute("href", `/report/${CACHED_USER}/story`);
  await expect(panel.getByRole("link", { name: /Every year/ })).toBeVisible();
});

test("the arrow keys move within the mode's tabs and between modes", async ({ page }) => {
  await page.goto(`/report/${CACHED_USER}`);
  await tab(page, "Overview").focus();
  await page.keyboard.press("ArrowRight");
  await expect(tab(page, "Skills")).toHaveAttribute("aria-selected", "true");
  await expect(page).toHaveURL(/#skills$/);
  // The tab list wraps inside Profile; it never lands on another mode's tab.
  await tab(page, "Skills").focus();
  await page.keyboard.press("End");
  await expect(tab(page, "Projects")).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowRight");
  await expect(tab(page, "Overview")).toHaveAttribute("aria-selected", "true");

  await mode(page, "Profile").focus();
  await page.keyboard.press("ArrowRight");
  await expect(mode(page, "Hire")).toHaveAttribute("aria-checked", "true");
  await expect(tab(page, "Job fit")).toHaveAttribute("aria-selected", "true");
});
