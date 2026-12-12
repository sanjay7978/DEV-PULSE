import { expect, test } from "@playwright/test";
import { CACHED_USER } from "./config";

test.use({ reducedMotion: "reduce", locale: "de-DE", timezoneId: "America/Los_Angeles" });

for (const width of [375, 768, 1440]) {
  test(`public report hydrates without horizontal overflow at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const hydrationErrors: string[] = [];
    const record = (message: string) => {
      if (/#418|hydration|did not match|cannot be a descendant/i.test(message)) hydrationErrors.push(message);
    };
    page.on("pageerror", (error) => record(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") record(message.text());
    });

    for (const path of ["/", "/trust", `/report/${CACHED_USER}`, "/story/sample"]) {
      expect((await page.goto(path))?.status()).toBe(200);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      if (path.startsWith("/report/")) await expect(page.getByTestId("score-timeline-headline")).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(width);
      if (path.startsWith("/report/")) {
        await expect(async () => {
          await page.keyboard.press("ControlOrMeta+k");
          await expect(page.getByRole("dialog", { name: "Command palette" })).toBeVisible({ timeout: 1_000 });
        }).toPass();
        await page.keyboard.press("Escape");
      }
    }
    expect(hydrationErrors).toEqual([]);
  });
}

test("Print / save as PDF prepares report evidence and produces a PDF", async ({ page }, testInfo) => {
  await page.addInitScript(() => {
    window.print = () => { document.body.dataset.printInvoked = "true"; };
  });
  await page.goto(`/report/${CACHED_USER}`);
  const print = page.getByRole("button", { name: "Print / save as PDF" });
  await expect(async () => {
    await print.click();
    await expect(page.locator("body")).toHaveAttribute("data-print-invoked", "true", { timeout: 1_000 });
  }).toPass();
  await page.emulateMedia({ media: "print" });
  await expect(print).toBeHidden();
  await expect(page.getByText("Every inspected repository", { exact: true })).toBeVisible();
  const printableProjects = page.getByTestId("projects-grid");
  await expect(printableProjects).toHaveCSS("display", "block");
  await expect(printableProjects.locator("li").first()).toHaveCSS("break-inside", "avoid");
  await expect(page.getByRole("link", { name: "bakery-ai-agent", exact: true }).first()).toHaveAttribute("href", /^https:\/\/github\.com\//);
  const pdf = await page.pdf({ format: "A4", path: testInfo.outputPath("report.pdf"), printBackground: true });
  expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
  expect(pdf.byteLength).toBeGreaterThan(10_000);
});
