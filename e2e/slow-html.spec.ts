import http from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test } from "@playwright/test";
import { CACHED_USER, E2E_PORT } from "./config";

/**
 * On a slow connection the page's HTML arrives in pieces. React used to start
 * too early, find a mismatch and rebuild the page in about a third of report
 * loads (`src/lib/hydration-guard.ts`). This proxy sends the HTML slowly.
 */
function slowHtmlProxy(pieceSize: () => number): Promise<{ origin: string; close: () => void }> {
  const server = http.createServer((request, response) => {
    const upstream = http.request(
      { host: "localhost", port: E2E_PORT, path: request.url, method: request.method, headers: { ...request.headers, "accept-encoding": "identity" } },
      (answer) => {
        response.writeHead(answer.statusCode ?? 502, answer.headers);
        if (!String(answer.headers["content-type"]).includes("text/html")) {
          answer.pipe(response);
          return;
        }
        const chunks: Buffer[] = [];
        answer.on("data", (chunk: Buffer) => chunks.push(chunk));
        answer.on("end", async () => {
          const html = Buffer.concat(chunks);
          const size = pieceSize();
          for (let at = 0; at < html.length && !response.destroyed; at += size) {
            response.write(html.subarray(at, at + size));
            await new Promise((resolve) => setTimeout(resolve, 25));
          }
          response.end();
        });
      },
    );
    upstream.on("error", () => response.destroy());
    request.pipe(upstream);
  });
  return new Promise((resolve) =>
    server.listen(0, () => resolve({ origin: `http://localhost:${(server.address() as AddressInfo).port}`, close: () => server.close() })),
  );
}

test("pages hydrate cleanly when their HTML arrives slowly", async ({ browser }) => {
  test.setTimeout(90_000);
  let load = 0;
  // A different piece size each time moves the moment React meets missing data.
  const proxy = await slowHtmlProxy(() => 6_000 + (load % 8) * 7_500);
  const errors: string[] = [];
  try {
    for (; load < 16; load++) {
      const context = await browser.newContext();
      const page = await context.newPage();
      const path = load % 4 === 3 ? "/" : `/report/${CACHED_USER}`;
      page.on("pageerror", (error) => errors.push(`${path}: ${error.message}`));
      await page.goto(`${proxy.origin}${path}`);
      // ⌘K works only once the page is hydrated.
      await expect(async () => {
        await page.keyboard.press("ControlOrMeta+k");
        await expect(page.getByRole("dialog", { name: "Command palette" })).toBeVisible({ timeout: 500 });
      }).toPass();
      await context.close();
    }
  } finally {
    proxy.close();
  }
  expect(errors).toEqual([]);
});
