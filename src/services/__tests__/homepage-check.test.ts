import { describe, expect, it } from "vitest";
import { checkHomepage, checkHomepages, isPrivateAddress, MAX_HOMEPAGE_CHECKS, parseHomepage } from "@/services/homepage-check";

describe("homepage guard", () => {
  it("treats loopback, private, link-local, CGNAT and metadata addresses as private", () => {
    for (const address of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "192.0.2.1", "198.51.100.1", "203.0.113.1", "2001:db8::1", "3fff::1", "2002::1", "64:ff9b::1"]) {
      expect(isPrivateAddress(address), address).toBe(true);
    }
    for (const address of ["8.8.8.8", "76.76.21.21", "2606:4700::6810:84e5"]) expect(isPrivateAddress(address), address).toBe(false);
    expect(isPrivateAddress("not-an-ip")).toBe(true);
  });

  it("refuses URLs it won't request, before any network call", () => {
    expect(parseHomepage("ftp://example.com")).toEqual({ reason: "not an http(s) URL" });
    expect(parseHomepage("http://localhost:3000")).toEqual({ reason: "non-standard port" });
    expect(parseHomepage("http://localhost")).toEqual({ reason: "private address" });
    expect(parseHomepage("http://169.254.169.254/latest/meta-data")).toEqual({ reason: "private address" });
    expect(parseHomepage("http://[::1]/")).toEqual({ reason: "private address" });
    expect(parseHomepage("https://user:pass@example.com")).toEqual({ reason: "URL contains credentials" });
    expect(parseHomepage("nonsense")).toEqual({ reason: "not a valid URL" });
    expect("url" in parseHomepage("https://shop.vercel.app/")).toBe(true);
  });

  it("reports a refused URL as not ok without requesting it", async () => {
    await expect(checkHomepage("http://127.0.0.1/admin")).resolves.toEqual({ ok: false, status: null, reason: "private address" });
  });

  it("checks at most the cap, a few at a time, and never throws", async () => {
    let running = 0;
    let peak = 0;
    const seen: string[] = [];
    const fake = async (url: string) => {
      running += 1;
      peak = Math.max(peak, running);
      seen.push(url);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running -= 1;
      if (url.includes("boom")) throw new Error("boom");
      return { ok: true, status: 200, reason: "HTTP 200" };
    };
    const urls = Array.from({ length: 15 }, (_, index) => `https://site-${index}.example.com`);
    const results = await checkHomepages(["https://boom.example.com", ...urls], fake);
    expect(seen).toHaveLength(MAX_HOMEPAGE_CHECKS);
    expect(peak).toBeLessThanOrEqual(4);
    expect(results.get("https://boom.example.com")).toEqual({ ok: false, status: null, reason: "no response" });
  });
});
