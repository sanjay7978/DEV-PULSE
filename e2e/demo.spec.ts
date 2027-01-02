import { type Locator, type Page, test } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CACHED_USER } from "./config";

/**
 * Records the ~60-second product demo against the seeded production build
 * (offline, like every e2e run). Skipped in normal runs; `npm run demo:video`
 * records it and `scripts/make-demo.mjs` turns it into the MP4, WebM, poster
 * and README GIF.
 */
test.skip(!process.env.DEMO, "set DEMO=1 to record the demo video");

const SIZE = { width: 1280, height: 800 };
export const RAW_VIDEO = "test-results/demo/raw.webm";

test.use({ viewport: SIZE, video: { mode: "on", size: SIZE }, colorScheme: "dark" });
test.setTimeout(180_000);

/** A visible cursor, since recorded video doesn't show the real one. */
async function addCursor(page: Page) {
  await page.addInitScript(() => {
    window.addEventListener("DOMContentLoaded", () => {
      const dot = document.createElement("div");
      dot.setAttribute("aria-hidden", "true");
      dot.style.cssText =
        "position:fixed;left:0;top:0;z-index:2147483647;width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:50%;background:rgb(255 255 255/0.85);box-shadow:0 0 0 2px rgb(46 160 67/0.9),0 4px 12px rgb(0 0 0/0.5);pointer-events:none;transition:transform 120ms";
      document.body.append(dot);
      window.addEventListener("mousemove", (event) => (dot.style.translate = `${event.clientX}px ${event.clientY}px`), { passive: true });
      window.addEventListener("mousedown", () => (dot.style.transform = "scale(0.7)"));
      window.addEventListener("mouseup", () => (dot.style.transform = ""));
    });
  });
}

const pause = (page: Page, ms: number) => page.waitForTimeout(ms);

/** Glides the cursor to an element, then clicks it. */
async function glideClick(page: Page, target: Locator) {
  await target.scrollIntoViewIfNeeded();
  // Let smooth scrolling settle before measuring where to click.
  await pause(page, 500);
  // The floating tools dock can cover the target: move it to the middle of the screen.
  const covered = await target.evaluate((element) => {
    const { left, top, width, height } = element.getBoundingClientRect();
    const hit = document.elementFromPoint(left + width / 2, top + height / 2);
    if (hit && (element.contains(hit) || hit.contains(element))) return false;
    element.scrollIntoView({ block: "center" });
    return true;
  });
  if (covered) await pause(page, 700);
  const box = await target.boundingBox();
  if (!box) throw new Error("target not visible");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 25 });
  await pause(page, 250);
  await page.mouse.down();
  await page.mouse.up();
}

/** Scrolls by `dy` pixels over about `ms`. */
async function glideScroll(page: Page, dy: number, ms = 1_200) {
  const steps = 30;
  for (let index = 0; index < steps; index++) {
    await page.mouse.wheel(0, dy / steps);
    await pause(page, ms / steps);
  }
  await pause(page, 400);
}

/** Scrolls until the element's top is `top` pixels below the top of the window. */
async function glideTo(page: Page, target: Locator, top: number, ms: number) {
  await glideScroll(page, (await target.boundingBox())!.y - top, ms);
}

test("demo", async ({ page }) => {
  await addCursor(page);
  await page.mouse.move(SIZE.width / 2, SIZE.height / 2);

  // 1. The landing hero and its live sky.
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  await pause(page, 1_600);

  // 2. Type a username and open the report.
  const search = page.getByRole("search", { name: "Analyze a GitHub profile" });
  await glideClick(page, search.getByLabel("GitHub username"));
  await page.keyboard.type(CACHED_USER, { delay: 110 });
  await pause(page, 400);
  await glideClick(page, search.getByRole("button", { name: /Analyze/ }));
  await page.waitForURL(`**/report/${CACHED_USER}`);
  await page.getByTestId("report-tabs").waitFor();

  // 3. The score gauge counts up; then the evidence and the code constellation.
  await pause(page, 2_000);
  await glideScroll(page, 620, 1_200);
  await pause(page, 900);
  const sky = page.getByTestId("constellation");
  // Stop with its title just below the sticky tab bar.
  await glideScroll(page, (await sky.boundingBox())!.y - 140, 1_300);
  const star = sky.getByTestId("constellation-star-button").first();
  await star.focus();
  await pause(page, 1_700);
  await page.keyboard.press("Escape");

  // 4. Skills, and the code behind a claim (this proof is seeded, so it shows real code offline).
  await page.getByTestId("report-tabs").evaluate((element) => window.scrollTo({ top: element.getBoundingClientRect().top + window.scrollY - 90, behavior: "smooth" }));
  await pause(page, 900);
  await glideClick(page, page.getByRole("tab", { name: /^Skills/ }));
  await pause(page, 900);
  const proof = page.getByRole("button", { name: "Show the code that proves React" });
  await glideClick(page, proof);
  await page.getByTestId("proof-snippet").first().waitFor();
  await pause(page, 2_600);
  await page.keyboard.press("Escape");
  await pause(page, 600);

  // 5. Share mode: Year in code.
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "smooth" }));
  await pause(page, 900);
  await glideClick(page, page.getByTestId("report-modes").getByRole("radio", { name: "Share" }));
  await pause(page, 700);
  await glideClick(page, page.getByTestId("year-button"));
  await page.getByTestId("last-year").waitFor();
  await pause(page, 1_200);
  // The calendar lifts off and settles beside the chapters; then the biggest build, and the card at the end.
  const timeline = page.getByTestId("story-timeline");
  await glideTo(page, timeline, 110, 2_800);
  await pause(page, 500);
  await glideTo(page, timeline.getByTestId("commit-moment").first(), 260, 1_200);
  await pause(page, 1_500);
  await glideTo(page, timeline.locator('[data-size="scene"]'), 110, 1_600);
  await pause(page, 1_700);
  await glideTo(page, page.getByTestId("story-ending"), 130, 1_600);
  await pause(page, 1_700);

  // 6. Back to the report, for the developer card.
  await page.goto(`/report/${CACHED_USER}#showcase`);
  await pause(page, 600);
  await glideClick(page, page.getByTestId("card-button"));
  await page.getByRole("dialog", { name: /^Developer card/ }).waitFor();
  await pause(page, 900);
  // "Open pack" has focus and floats (never "stable" enough to click), so press it with the keyboard.
  await page.keyboard.press("Enter");
  await pause(page, 3_600);
  await page.keyboard.press("Escape");
  await pause(page, 600);

  // 7. Back on the landing page: match the sample against a job, no sign-in needed.
  await page.goto("/#sample");
  await pause(page, 700);
  await glideClick(page, page.getByTestId("report-modes").getByRole("radio", { name: "Hire" }));
  await pause(page, 800);
  await glideClick(page, page.getByRole("button", { name: "Match against this job" }));
  await page.getByTestId("required-summary").waitFor();
  await pause(page, 1_000);
  await glideScroll(page, 420, 1_200);
  await pause(page, 1_500);

  mkdirSync("test-results/demo", { recursive: true });
  const video = page.video();
  await page.close();
  await video?.saveAs(RAW_VIDEO);
});
