import { expect, test } from "@playwright/test";
import { CACHED_USER, LEGACY_USER, LEGACY_VERSION } from "./config";

test.describe("signed out", () => {
  test("landing page shows the static sample report", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Read a GitHub profile");
    await expect(page.getByRole("link", { name: /Sign in with Google/ }).first()).toHaveAttribute("href", "/api/auth/login");

    const sample = page.locator("#sample");
    await expect(sample.getByRole("meter", { name: "Developer Intelligence Score" })).toBeVisible();
    await expect(sample.getByRole("radiogroup", { name: "Score for role" })).toBeVisible();
    // The sample is re-scored live, so it carries an exact fix plan rather than estimated next steps.
    await expect(sample.getByRole("heading", { name: "Fix my profile" })).toBeVisible();
    await expect(sample.getByTestId("fix-step").first()).toBeVisible();
  });

  test("dark is the default, and the theme toggle switches and persists", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/");
    await expect(page.locator("html")).toHaveClass(/dark/);
    await page.getByRole("button", { name: "Switch to light theme" }).click();
    await expect(page.locator("html")).not.toHaveClass(/dark/);
    await page.reload();
    await expect(page.locator("html")).not.toHaveClass(/dark/);
    await page.getByRole("button", { name: "Switch to dark theme" }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
  });

  test("protected pages explain sign-in and preserve the destination", async ({ page }) => {
    for (const [path, label] of [["/dashboard", "your dashboard"], ["/compare", "Compare"]]) {
      await page.goto(path);
      await expect(page.getByText(`Sign in to open ${label}.`)).toBeVisible();
      await expect(page.getByRole("link", { name: "Continue with Google" })).toHaveAttribute("href", `/api/auth/login?next=${encodeURIComponent(path)}`);
    }
  });

  test("auth errors from the OAuth callback are explained", async ({ page }) => {
    await page.goto("/?error=auth_state_mismatch");
    await expect(page.getByText("Your sign-in session expired or was tampered with")).toBeVisible();
  });

  test("a shared report is public and not indexed", async ({ page }) => {
    await page.goto(`/report/${CACHED_USER}`);
    await expect(page.getByRole("meter", { name: "Developer Intelligence Score" })).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    // The viva and its question list need a session.
    await expect(page.getByTestId("viva-open")).toHaveCount(0);
    await expect(page.getByTestId("viva-list-open")).toHaveCount(0);
    // Signed-in tools are locked tabs that explain themselves and offer sign-in.
    await page.getByTestId("report-modes").getByRole("radio", { name: "Hire" }).click();
    await expect(page.getByRole("tab", { name: /Job fit/ })).toHaveAttribute("aria-selected", "true");
    const prompt = page.getByRole("tabpanel", { name: /Job fit/ }).getByTestId("sign-in-prompt");
    await expect(prompt).toContainText("Match this profile against a job");
    await expect(prompt.getByRole("link")).toHaveAttribute("href", `/api/auth/login?next=${encodeURIComponent(`/report/${CACHED_USER}#job-fit`)}`);
  });

  test("an expired previous-version snapshot remains public", async ({ page }) => {
    await page.goto(`/report/${LEGACY_USER}`);
    await expect(page.getByRole("meter", { name: "Developer Intelligence Score" })).toBeVisible();
    await expect(page.getByText(new RegExp(`Saved snapshot.*scoring version ${LEGACY_VERSION}`))).toBeVisible();
    await expect(page.getByRole("link", { name: "Sign in to refresh" })).toBeVisible();
  });

  test("an invalid percent-character profile produces a 404", async ({ page }) => {
    expect((await page.goto("/report/%25"))?.status()).toBe(404);
  });

  test("a shared report shows the score timeline and why it moved", async ({ page }) => {
    await page.goto(`/report/${CACHED_USER}`);
    const timeline = page.getByTestId("score-timeline");
    await expect(timeline.getByTestId("score-timeline-headline")).toHaveText(/^Up 8 since /);
    await expect(timeline.getByTestId("score-timeline-because")).toHaveText("Latest: +8 because you added tests to kernel-log-root-cause-analyzer");
    const reasons = timeline.getByRole("list", { name: "What changed" });
    await expect(reasons).toContainText("Added tests to kernel-log-root-cause-analyzer");
    await expect(reasons.getByRole("link", { name: "kernel-log-root-cause-analyzer" })).toHaveAttribute("href", `https://github.com/${CACHED_USER}/kernel-log-root-cause-analyzer`);
  });

  test("the landing demo has no score history", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("#sample").getByRole("heading", { name: "Fix my profile" })).toBeVisible();
    await expect(page.getByTestId("score-timeline")).toHaveCount(0);
  });

  test("a report nobody has generated yet says so", async ({ page }) => {
    await page.goto("/report/nobody-analyzed-this");
    await expect(page.getByText("No report yet")).toBeVisible();
  });

  test("unknown routes render the 404 page", async ({ page }) => {
    const response = await page.goto("/definitely/not/here");
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  });

  test("search engines get the public pages and never a report", async ({ request }) => {
    const robots = await (await request.get("/robots.txt")).text();
    expect(robots).toContain("Disallow: /api/");
    // Reports rely on noindex, which only works if crawlers may open them.
    expect(robots).not.toMatch(/Disallow: \/(report|r\b|$)/m);
    const sitemap = await (await request.get("/sitemap.xml")).text();
    expect(sitemap).toContain("/trust</loc>");
    expect(sitemap).not.toContain("/report/");
  });

  test("scores never show a half-counted number", async ({ page }) => {
    // Record every text the sample card's score shows from the first paint on.
    await page.addInitScript(() => {
      const seen = new Set<string>();
      (window as unknown as { seen: Set<string> }).seen = seen;
      const look = () => {
        const text = document.querySelector('a[href="#sample"] .tabular-nums.text-5xl')?.textContent;
        if (text) seen.add(text);
        requestAnimationFrame(look);
      };
      look();
    });
    await page.goto("/");
    await page.waitForTimeout(1_500);
    expect(await page.evaluate(() => [...(window as unknown as { seen: Set<string> }).seen])).toHaveLength(1);
  });

  test("a long language name stays inside its tile", async ({ page }) => {
    for (const width of [390, 640, 1024, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/report/${CACHED_USER}`);
      const tile = page.getByTestId("headline-facts").locator("dd span").filter({ hasText: /^[A-Z][A-Za-z ]+$/ }).first();
      const fits = await tile.evaluate((node) => {
        for (const text of [node.textContent!, "Jupyter Notebook"]) {
          (node as HTMLElement).textContent = text;
          (node as HTMLElement).style.setProperty("--fit", `${Math.floor(160 / text.length)}cqw`);
          const box = node.closest("dl > div")!.getBoundingClientRect();
          if (node.getBoundingClientRect().right > box.right - 8) return `${text} overflows`;
          if (parseFloat(getComputedStyle(node).fontSize) < 12) return `${text} is too small`;
        }
        return "fits";
      });
      expect(fits, `at ${width}px`).toBe("fits");
    }
  });

  test("the hero leads with three headline numbers", async ({ page }) => {
    await page.goto(`/report/${CACHED_USER}`);
    const facts = page.getByTestId("headline-facts");
    await expect(facts).toContainText("Original repos");
    await expect(facts).toContainText("Top language");
    await expect(facts).toContainText(/Active weeks this year\s*\d+\s*\/ 52/);
    await expect(page.getByTestId("repo-counts")).toContainText("public repos");
  });

  test("a shared link opens straight to a tab", async ({ page }) => {
    await page.goto(`/report/${CACHED_USER}#projects`);
    await expect(page.getByRole("tab", { name: "Projects" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("project-card").first()).toBeVisible();
  });

  test("the landing search opens a public report, and motion respects reduced-motion", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await expect(page.locator("h1")).toHaveCSS("opacity", "1");
    await page.getByRole("search", { name: "Analyze a GitHub profile" }).getByLabel("GitHub username").fill(`https://github.com/${CACHED_USER}`);
    await page.getByRole("button", { name: /Analyze free/ }).click();
    await expect(page).toHaveURL(new RegExp(`/report/${CACHED_USER}$`));
    await expect(page.getByRole("meter", { name: "Developer Intelligence Score" })).toBeVisible();
  });
});

test.describe("code constellation", () => {
  test("a star shows its repo in the panel and opens it in the projects tab", async ({ page }) => {
    await page.goto(`/report/${CACHED_USER}`);
    const sky = page.getByTestId("constellation");
    await expect(sky.getByRole("heading", { name: "Code constellation" })).toBeVisible();
    await expect(sky).toContainText(/\d+ repositories in \d+ languages/);
    // The sky draws once it is near the screen.
    await sky.scrollIntoViewIfNeeded();
    await expect(page.getByTestId("constellation-stage")).toHaveAttribute("data-ready", "true");

    // Stars drift with the sky, so drive them with the keyboard.
    const star = sky.getByRole("button", { name: /^kernel-log-root-cause-analyzer, Python/ });
    await star.focus();
    const panel = sky.getByTestId("constellation-panel");
    await expect(panel).toContainText("kernel-log-root-cause-analyzer");
    await expect(panel).toContainText("19");
    await page.keyboard.press("Enter");
    await expect(star).toHaveAttribute("aria-pressed", "true");
    await panel.getByRole("button", { name: /Open in Projects/ }).click();

    await expect(page.getByRole("tab", { name: "Projects" })).toHaveAttribute("aria-selected", "true");
    const card = page.locator("#project-kernel-log-root-cause-analyzer");
    await expect(card).toHaveAttribute("data-focused", "true");
    await expect(card).toBeInViewport();
  });

  test("the evidence comes before the sky, and other tabs don't show it", async ({ page }) => {
    for (const width of [1280, 375]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`/report/${CACHED_USER}`);
      const top = async (id: string) => (await page.getByTestId(id).boundingBox())!.y;
      expect(await top("report-tabs")).toBeLessThan(await top("score-breakdown"));
      expect(await top("score-breakdown")).toBeLessThan(await top("constellation"));
      expect(await top("constellation")).toBeLessThan(await top("fix-plan-section"));
    }
    await page.getByRole("tab", { name: /^Skills/ }).click();
    await expect(page.getByTestId("constellation")).toBeHidden();
  });

  test("the feature menu opens the sky from another tab", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`/report/${CACHED_USER}#skills`);
    await expect(page.getByRole("tab", { name: /^Skills/ })).toHaveAttribute("aria-selected", "true");
    const launcher = page.getByTestId("feature-launcher");
    await page.evaluate(() => window.dispatchEvent(new Event("devpulse:open-launcher")));
    await launcher.getByRole("button", { name: /Code constellation/ }).first().click();
    await expect(page.getByRole("tab", { name: /^Overview/ })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("constellation")).toBeInViewport();
    // It was laid out while its tab was hidden, so check it really drew.
    await expect(page.getByTestId("constellation-stage")).toHaveAttribute("data-ready", "true");
    const canvas = (await page.getByTestId("constellation-stage").locator("canvas").boundingBox())!;
    expect(canvas.width).toBeGreaterThan(300);
  });

  test("a technology lights up its constellation", async ({ page }) => {
    await page.goto(`/report/${CACHED_USER}`);
    const sky = page.getByTestId("constellation");
    const lit = sky.locator('[data-testid="constellation-star-button"][data-highlight]');
    await expect(lit).toHaveCount(0);
    const chip = sky.getByRole("button", { name: /^React \d+/ });
    await chip.click();
    await expect(chip).toHaveAttribute("aria-pressed", "true");
    const count = Number((await chip.textContent())?.match(/\d+/)?.[0]);
    await expect(lit).toHaveCount(count);
  });

  test("the time machine replays repos being created", async ({ page }) => {
    await page.goto(`/report/${CACHED_USER}`);
    const sky = page.getByTestId("constellation");
    await sky.scrollIntoViewIfNeeded();
    await expect(page.getByTestId("constellation-stage")).toHaveAttribute("data-ready", "true");
    const total = await sky.getByTestId("constellation-star-button").count();
    await expect(sky.getByTestId("constellation-time")).toContainText(`${total} of ${total} repos`);

    const scrubber = sky.getByTestId("constellation-scrubber");
    await scrubber.fill(await scrubber.getAttribute("min") ?? "0");
    await expect(sky.getByTestId("constellation-time")).not.toContainText(`${total} of ${total}`);
    const shown = Number((await sky.getByTestId("constellation-time").textContent())?.match(/(\d+) of/)?.[1]);
    expect(shown).toBeLessThan(total);
    await expect(sky.locator('[data-testid="constellation-star-button"]:not([hidden])')).toHaveCount(shown);

    await sky.getByTestId("constellation-play").click();
    await expect(sky.getByTestId("constellation-time")).toContainText(`${total} of ${total} repos`, { timeout: 15_000 });
  });

  test("explore opens a fullscreen sky that Escape closes, and the sky saves as a wallpaper", async ({ page }) => {
    await page.goto(`/report/${CACHED_USER}`);
    const sky = page.getByTestId("constellation");
    await sky.getByRole("button", { name: /Explore/ }).click();
    const dialog = page.getByRole("dialog", { name: /sky, fullscreen/ });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByTestId("constellation-stage")).toHaveAttribute("data-ready", "true");
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);

    const [download] = await Promise.all([page.waitForEvent("download"), sky.getByTestId("constellation-wallpaper").click()]);
    expect(download.suggestedFilename()).toMatch(/-devpulse-sky\.png$/);
  });

  test("the landing hero draws the sample sky, also with reduced motion", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    const hero = page.getByTestId("landing-constellation");
    await expect(hero).toHaveAttribute("data-ready", "true");
    await expect(hero.locator("canvas")).toHaveCSS("opacity", "1");
  });

  test("without JavaScript the static sky is shown", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto(`/report/${CACHED_USER}`);
    const fallback = page.getByTestId("constellation").locator("[data-sky-fallback] svg:visible");
    await expect(fallback).toHaveCount(1);
    expect(await fallback.getByTestId("constellation-star").count()).toBeGreaterThan(5);
    await context.close();
  });

  test("the share image is a PNG", async ({ request }) => {
    const response = await request.get(`/report/${CACHED_USER}/opengraph-image`);
    expect(response.ok()).toBe(true);
    expect(response.headers()["content-type"]).toContain("image/png");
  });
});

test.describe("landing demo video", () => {
  test("loads nothing until it's near, then plays muted on screen", async ({ page }) => {
    await page.goto("/");
    const video = page.getByTestId("demo-video");
    await expect(video).toHaveAttribute("poster", "/demo/poster.jpg");
    await expect(video).toHaveAttribute("preload", "none");
    expect(await video.evaluate((element: HTMLVideoElement) => element.muted)).toBe(true);
    await video.scrollIntoViewIfNeeded();
    await expect.poll(() => video.evaluate((element: HTMLVideoElement) => !element.paused)).toBe(true);
    expect((await page.request.get("/demo/devpulse-demo.mp4")).ok()).toBe(true);
  });

  test("with reduced motion it doesn't autoplay and shows controls", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    const video = page.getByTestId("demo-video");
    await video.scrollIntoViewIfNeeded();
    await expect(video).toHaveAttribute("controls", "");
    await page.waitForTimeout(500);
    expect(await video.evaluate((element: HTMLVideoElement) => element.paused)).toBe(true);
  });
});
