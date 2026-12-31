import { expect, type Page, test } from "@playwright/test";

/** Job fit and Resume check on the landing sample: open to everyone, run in the browser. */

test.use({ reducedMotion: "reduce" });

/** Everything the page sends after it loads, so a test can prove the text stays in the browser. */
function recordPosts(page: Page): string[] {
  const posts: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET") posts.push(`${request.method()} ${request.url()}`);
  });
  return posts;
}

const openHire = async (page: Page) => {
  await page.goto("/");
  await page.getByTestId("report-modes").getByRole("radio", { name: "Hire" }).click();
};

test("a visitor matches a job against the sample without signing in", async ({ page }) => {
  const posts = recordPosts(page);
  await openHire(page);
  const panel = page.getByRole("tabpanel", { name: /Job fit/ });
  await expect(panel.getByTestId("sign-in-prompt")).toHaveCount(0);
  await expect(panel.getByLabel("Job description")).toHaveValue(/Kubernetes/);
  await panel.getByRole("button", { name: "Match against this job" }).click();
  await expect(panel.getByTestId("required-summary")).toHaveText(/^\d+ of \d+ required skills demonstrated$/);
  await expect(panel.locator('[data-status="demonstrated"]').first()).toBeVisible();
  await expect(panel).toContainText("DevPulse keyword rules (no AI)");

  await panel.getByRole("button", { name: "Try another job" }).click();
  await panel.getByLabel("Job description").fill("We are hiring a backend engineer. Requirements: Rust and Terraform in production.");
  await panel.getByRole("button", { name: "Match against this job" }).click();
  await expect(panel.getByTestId("required-summary")).toHaveText("0 of 2 required skills demonstrated");
  await expect(panel.getByTestId("sample-note").getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/api/auth/login?next=%2Fdashboard");
  expect(posts).toEqual([]);
});

test("a visitor checks the example resume against the sample", async ({ page }) => {
  const posts = recordPosts(page);
  await openHire(page);
  await page.getByRole("tab", { name: /^Resume/ }).click();
  const panel = page.getByRole("tabpanel", { name: /Resume/ });
  await expect(panel.getByRole("tab", { name: "Upload PDF" })).toHaveCount(0);
  await panel.getByRole("button", { name: "Check the resume" }).click();
  const result = panel.getByTestId("resume-check-result");
  await expect(result.getByTestId("resume-summary")).toHaveText(/^\d+ of \d+ checkable claims are backed by public code$/);
  await expect(result.getByTestId("project-check")).toHaveCount(4);
  await expect(result.getByTestId("skills-not-visible")).toContainText("Kubernetes");
  expect(posts).toEqual([]);
});

test("the feature list opens both tools on the sample instead of asking to sign in", async ({ page }) => {
  await page.goto("/");
  const features = page.getByTestId("feature-bento");
  await features.getByRole("button", { name: /^Resume check/ }).click();
  await expect(page.getByRole("tab", { name: /^Resume/ })).toHaveAttribute("aria-selected", "true");
  await features.getByRole("button", { name: /^Job fit/ }).click();
  await expect(page.getByRole("tab", { name: /^Job fit/ })).toHaveAttribute("aria-selected", "true");
  // Tools that need an account still say so.
  await expect(features.getByRole("link", { name: /Shortlist/ })).toHaveAttribute("href", "/api/auth/login");
});
