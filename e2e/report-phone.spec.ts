import { expect, test } from "@playwright/test";
import { CACHED_USER } from "./config";

/** The report on a phone: the score comes first, and the tools dock never ends up on the disclaimer. */

const PHONE = { width: 375, height: 812 };
test.use({ viewport: PHONE, reducedMotion: "reduce" });

test("the score is on the first screen, with its parts under it", async ({ page }) => {
  await page.goto(`/report/${CACHED_USER}`);
  const gauge = page.getByRole("meter", { name: "Developer Intelligence Score" }).first();
  const box = (await gauge.boundingBox())!;
  // The bottom bar covers the last 64 px.
  expect(box.y + box.height).toBeLessThan(PHONE.height - 64);

  const parts = page.getByTestId("score-parts");
  await expect(parts).toContainText("Repository quality");
  expect((await parts.boundingBox())!.y).toBeLessThan((await page.getByTestId("headline-facts").boundingBox())!.y);

  await parts.getByRole("link", { name: "See the evidence behind each part" }).click();
  await expect(page.getByTestId("score-breakdown")).toBeInViewport();
});

for (const [name, viewport] of [["phone", PHONE], ["desktop", { width: 1280, height: 800 }]] as const) {
  test(`the dock rests above the disclaimer on a ${name}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto(`/report/${CACHED_USER}`);
    const dock = page.getByTestId("tools-dock");
    await page.getByTestId("fix-plan-section").scrollIntoViewIfNeeded();
    await expect(dock).toBeInViewport();

    const disclaimer = page.getByText("shouldn't be used as the sole basis for a hiring decision", { exact: false });
    // Whatever part of the end of the page is on screen, the two never overlap.
    for (const block of ["end", "center", "start"] as const) {
      await disclaimer.evaluate((element, position) => element.scrollIntoView({ block: position }), block);
      await expect(dock).toBeVisible();
      const [a, b] = [(await dock.boundingBox())!, (await disclaimer.boundingBox())!];
      expect(a.y + a.height).toBeLessThanOrEqual(b.y);
    }
  });
}
