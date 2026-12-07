import { expect, test } from "@playwright/test";

/** /trust: public, and the lab runs the real engine in the browser. */

test.use({ reducedMotion: "reduce" });

test("the lab refuses each attack and counts real evidence", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto("/trust");
  await expect(page.getByRole("heading", { level: 1, name: "Don't trust the score. Try to fool it." })).toBeVisible();

  const lab = page.getByTestId("trust-lab");
  const verdict = lab.getByTestId("lab-verdict-text");
  // The keyword-stuffed README is the starting attack.
  await expect(lab.getByRole("button", { name: "Keyword-stuffed README" })).toHaveAttribute("aria-pressed", "true");
  await expect(verdict).toContainText("0 counted");
  await expect(lab.getByTestId("lab-mentioned")).toContainText("Kubernetes");

  await lab.getByRole("button", { name: "Fork a famous repo" }).click();
  await expect(lab.getByTestId("lab-class")).toHaveText("Fork");
  await expect(verdict).toContainText("counts for nothing");

  await lab.getByRole("button", { name: "Lookalike packages" }).click();
  await expect(lab.getByTestId("lab-counted")).toHaveText("Nothing");

  // Edit the repo by hand: a real dependency counts at once.
  await lab.getByLabel("package.json dependencies").fill("react");
  await expect(lab.getByTestId("lab-counted")).toContainText("React");
  await expect(lab.getByTestId("lab-counted")).toContainText("package.json");
  await expect(lab.getByRole("button", { name: "Lookalike packages" })).toHaveAttribute("aria-pressed", "false");

  await lab.getByText(".github/workflows/ci.yml").click();
  await expect(lab.locator('[data-practice="ci"]')).not.toContainText("0/3");

  await lab.getByRole("button", { name: "The real thing" }).click();
  await expect(verdict).toContainText("4 of 4 engineering practices");

  // Proof, not names: a test folder with no tests in it earns nothing.
  await lab.getByRole("button", { name: "Empty test folder" }).click();
  await expect(verdict).toContainText("automated tests earn 0 points");

  await expect(page.getByTestId("score-anatomy").locator("details")).toHaveCount(6);
  await expect(page.getByTestId("guardrail")).toHaveCount(9);
  await expect(page.getByTestId("eval-card")).toHaveCount(4);
  await expect(page.getByTestId("data-ledger")).toContainText("Resume claims");
  expect(errors).toEqual([]);
});

test("the footer and ⌘K lead to it", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("contentinfo").getByRole("link", { name: "Trust" }).click();
  await expect(page).toHaveURL(/\/trust$/);

  await page.goto("/");
  const palette = page.getByRole("dialog", { name: "Command palette" });
  await expect(async () => {
    await page.keyboard.press("ControlOrMeta+k");
    await expect(palette).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await palette.getByLabel("Search commands").fill("fool the engine");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/trust$/);
});
