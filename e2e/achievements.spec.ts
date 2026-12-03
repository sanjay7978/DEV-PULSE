import { expect, type Page, test } from "@playwright/test";
import { CACHED_USER } from "./config";

/** Achievements: badges earned from code, with their evidence and next steps. */

test.use({ reducedMotion: "reduce" });

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  return errors;
}

test("the hero chip opens the achievements tab with matching counts", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto(`/report/${CACHED_USER}`);
  const chip = page.getByTestId("achievements-chip");
  const [unlocked, total] = ((await chip.textContent()) ?? "").match(/\d+/g)!.map(Number);
  await chip.click();
  await expect(page.getByRole("tab", { name: "Achievements" })).toHaveAttribute("aria-selected", "true");

  const panel = page.getByRole("tabpanel", { name: "Achievements" });
  await expect(panel.getByTestId("achievement")).toHaveCount(total);
  await expect(panel.getByTestId("achievement-unlocked")).toHaveText(String(unlocked));
  expect(errors).toEqual([]);
});

test("a badge shows its tiers, evidence and next step; filters narrow the grid", async ({ page }) => {
  await page.goto(`/report/${CACHED_USER}#achievements`);
  const panel = page.getByRole("tabpanel", { name: "Achievements" });

  // A badge with repos as evidence links to them and to the code that proves them.
  await panel.locator('[data-achievement="creator"]').click();
  const detail = page.getByRole("dialog", { name: "Creator achievement" });
  await expect(detail).toBeVisible();
  await expect(detail.getByTestId("achievement-evidence").getByRole("link").first()).toHaveAttribute("href", new RegExp(`github.com/${CACHED_USER}/`));
  await page.keyboard.press("Escape");
  await expect(detail).toBeHidden();

  // Anything below Platinum says what to do next.
  const notGold = panel.locator('[data-testid="achievement"]:not([data-tier="4"])').first();
  await notGold.click();
  await expect(page.getByTestId("achievement-next-step")).toContainText(/to reach (Bronze|Silver|Gold|Platinum)\./);
  await page.keyboard.press("Escape");

  // The Locked filter shows only badges at tier 0.
  await panel.getByRole("button", { name: /^Locked/ }).click();
  const shown = panel.getByTestId("achievement");
  for (const tier of await shown.evaluateAll((items) => items.map((item) => item.getAttribute("data-tier")))) expect(tier).toBe("0");
});

test("⌘K and the launcher open achievements; the landing tile opens the sample's tab", async ({ page }) => {
  await page.goto(`/report/${CACHED_USER}`);
  const palette = page.getByRole("dialog", { name: "Command palette" });
  // The shortcut only works once the page has hydrated.
  await expect(async () => {
    await page.keyboard.press("ControlOrMeta+k");
    await expect(palette).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await palette.getByLabel("Search commands").fill("achievements");
  await palette.getByLabel("Search commands").press("Enter");
  await expect(page.getByRole("tab", { name: "Achievements" })).toHaveAttribute("aria-selected", "true");

  await page.goto("/");
  await page.getByTestId("feature-bento").getByRole("tab", { name: /Share/ }).click();
  await page.getByTestId("feature-bento").getByRole("button", { name: /Achievements/ }).click();
  await expect(page.locator("#sample").getByRole("tab", { name: "Achievements" })).toHaveAttribute("aria-selected", "true");
});
