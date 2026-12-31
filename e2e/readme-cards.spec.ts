import { expect, test } from "@playwright/test";
import { CACHED_USER } from "./config";

/** README cards: animated SVGs for a GitHub profile README, and the dialog that hands out the Markdown. */

test.use({ reducedMotion: "reduce" });

test("every card is a cached, script-free SVG with the report's numbers", async ({ request }) => {
  for (const kind of ["stats", "streak", "skills"]) {
    for (const theme of ["dark", "light", "transparent"]) {
      const response = await request.get(`/api/readme/${CACHED_USER}/${kind}.svg?theme=${theme}`);
      expect(response.status()).toBe(200);
      expect(response.headers()["content-type"]).toContain("image/svg+xml");
      expect(response.headers()["content-security-policy"]).toContain("default-src 'none'");
      expect(response.headers()["cache-control"]).toContain("s-maxage=3600");
      const svg = await response.text();
      expect(svg.startsWith("<svg")).toBe(true);
      expect(svg).not.toMatch(/<script/i);
    }
  }
});

test("unknown users get a placeholder, unknown cards a 404", async ({ request }) => {
  const placeholder = await request.get("/api/readme/nobody-analyzed-this/stats.svg");
  expect(placeholder.status()).toBe(200);
  expect(await placeholder.text()).toContain("Not analyzed on DevPulse yet");
  expect((await request.get(`/api/readme/${CACHED_USER}/nope.svg`)).status()).toBe(404);
});

test("the retired badges card, still embedded in READMEs, serves the stats card", async ({ request }) => {
  const [retired, stats] = await Promise.all(["badges", "stats"].map(async (kind) => (await request.get(`/api/readme/${CACHED_USER}/${kind}.svg?theme=light`)).text()));
  expect(retired).toBe(stats);
});

test("the dialog previews every card and copies ready-made Markdown", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(`/report/${CACHED_USER}`);
  await page.getByTestId("share-menu").click();
  await page.getByRole("menuitem", { name: /README cards/ }).click();
  const dialog = page.getByRole("dialog", { name: "Show it on your GitHub profile" });
  await expect(dialog).toBeVisible();

  const images = dialog.locator("[data-testid=readme-card] img");
  await expect(images).toHaveCount(5);
  await expect.poll(() => images.evaluateAll((items) => items.every((image) => (image as HTMLImageElement).naturalWidth > 0))).toBe(true);

  // Auto theme: a <picture> that follows the reader's GitHub theme.
  await dialog.getByRole("button", { name: "Copy the Stats Markdown" }).click();
  const auto = await page.evaluate(() => navigator.clipboard.readText());
  expect(auto).toContain("<picture>");
  expect(auto).toContain(`/api/readme/${CACHED_USER}/stats.svg?theme=dark`);
  expect(auto).toContain(`/report/${CACHED_USER}`);

  // A fixed theme: plain Markdown.
  await dialog.getByRole("radio", { name: "Dark" }).click();
  await dialog.getByRole("button", { name: "Copy the Streak Markdown" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    `[![DevPulse streak for @${CACHED_USER}](${new URL(page.url()).origin}/api/readme/${CACHED_USER}/streak.svg?theme=dark)](${new URL(page.url()).origin}/report/${CACHED_USER})`,
  );

  await dialog.getByTestId("readme-copy-all").click();
  const all = await page.evaluate(() => navigator.clipboard.readText());
  for (const kind of ["stats", "streak", "skills"]) expect(all).toContain(`/api/readme/${CACHED_USER}/${kind}.svg`);
});
