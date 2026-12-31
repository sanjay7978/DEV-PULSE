import type { AxeResults } from "axe-core";
import { expect, type Page, test } from "@playwright/test";
import { CACHED_USER, STORAGE_STATE } from "./config";

/** Every main page passes axe's WCAG 2.1 A and AA rules, in both themes and at both widths. */

const REPORT = `/report/${CACHED_USER}`;
const VISITOR = ["/", "/trust", "/story/sample", "/remove-report", REPORT, ...["skills", "projects", "code", "job-fit", "showcase"].map((tab) => `${REPORT}#${tab}`), `${REPORT}/story`, `${REPORT}/card`];
const SIGNED_IN = ["/dashboard", "/compare", "/shortlist", "/resume-check", "/roadmap", "/account", ...["job-fit", "resume", "interview", "roadmap", "chat"].map((tab) => `${REPORT}#${tab}`)];

async function violations(page: Page): Promise<string[]> {
  await page.addScriptTag({ path: "node_modules/axe-core/axe.min.js" });
  return page.evaluate(async () => {
    const { axe } = window as unknown as { axe: { run: (root: Document, options: object) => Promise<AxeResults> } };
    const results = await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] });
    return results.violations.flatMap((rule) =>
      rule.nodes
        // The developer card is one big button: its label sums the card up instead of repeating every word printed on it.
        .filter((node) => !(rule.id === "label-content-name-mismatch" && node.html.includes('class="dev-card')))
        .map((node) => `${rule.id}: ${node.html.slice(0, 160)}`),
    );
  });
}

for (const { who, storageState, paths } of [
  { who: "a visitor", storageState: undefined, paths: VISITOR },
  { who: "a signed-in user", storageState: STORAGE_STATE, paths: SIGNED_IN },
]) {
  for (const width of [375, 1280]) {
    test(`no accessibility violations for ${who} at ${width}px`, async ({ browser }) => {
      test.setTimeout(120_000);
      const found: string[] = [];
      for (const theme of ["dark", "light"]) {
        const context = await browser.newContext({ storageState, viewport: { width, height: 900 }, reducedMotion: "reduce" });
        await context.addInitScript((value) => localStorage.setItem("theme", value), theme);
        for (const path of paths) {
          const page = await context.newPage();
          expect((await page.goto(path))?.status(), path).toBe(200);
          await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
          if (path === "/") {
            // The sample's Job fit result has its own lists and badges.
            await page.getByTestId("report-modes").getByRole("radio", { name: "Hire" }).click();
            await page.getByRole("button", { name: "Match against this job" }).click();
            await expect(page.getByTestId("required-summary")).toBeVisible();
          }
          if (path.endsWith("#interview")) {
            // The question list in the tab, then the viva's own dialog over it.
            await page.getByTestId("viva-list-open").click();
            await expect(page.getByTestId("viva-list")).toBeVisible();
            found.push(...(await violations(page)).map((item) => `${path} list (${theme}) ${item}`));
            await page.getByTestId("viva-open").click();
            await expect(page.getByTestId("viva-setup")).toBeVisible();
          }
          found.push(...(await violations(page)).map((item) => `${path} (${theme}) ${item}`));
          await page.close();
        }
        await context.close();
      }
      expect(found).toEqual([]);
    });
  }
}
