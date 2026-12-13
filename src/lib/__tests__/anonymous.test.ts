import { describe, expect, it } from "vitest";
import { ANON_COOKIE_NAME, anonymousCookieHeader, anonymousId, anonymousLimitKeys, ipLimitKey } from "@/lib/anonymous";

describe("anonymous visitors", () => {
  it("keeps a valid cookie id and replaces anything else with a fresh random one", () => {
    const kept = anonymousId("AbCdEfGhIjKlMnOpQrStUv");
    expect(kept).toEqual({ id: "AbCdEfGhIjKlMnOpQrStUv", fresh: false });
    for (const bad of [undefined, "", "short", "has spaces in it ......", "x".repeat(23), "AbCdEfGhIjKlMnOpQrSt;v"]) {
      const made = anonymousId(bad);
      expect(made.fresh).toBe(true);
      expect(made.id).toMatch(/^[A-Za-z0-9_-]{22}$/);
    }
    expect(anonymousId(undefined).id).not.toBe(anonymousId(undefined).id);
  });

  it("never puts the raw IP in a rate-limit key", () => {
    const ip = "203.0.113.42";
    const keys = anonymousLimitKeys(ip, "AbCdEfGhIjKlMnOpQrStUv");
    expect(keys.ip).toMatch(/^analyze:anon:ip:[A-Za-z0-9_-]{43}$/);
    expect(keys.id).toMatch(/^analyze:anon:id:[A-Za-z0-9_-]{32}$/);
    expect(JSON.stringify(keys)).not.toContain(ip);
    const hourlyKey = ipLimitKey("analyze:ip", ip);
    expect(hourlyKey).toMatch(/^analyze:ip:[A-Za-z0-9_-]{43}$/);
    expect(hourlyKey.split(":").at(-1)).not.toBe(keys.ip.split(":").at(-1));
    expect(JSON.stringify(keys)).not.toContain("AbCdEfGhIjKlMnOpQrStUv");
  });

  it("is stable per visitor, and the salt changes the IP hash", () => {
    expect(anonymousLimitKeys("198.51.100.7", "a")).toEqual(anonymousLimitKeys("198.51.100.7", "a"));
    expect(anonymousLimitKeys("198.51.100.7", "a").ip).not.toBe(anonymousLimitKeys("198.51.100.8", "a").ip);
    expect(anonymousLimitKeys("198.51.100.7", "a", "salt-one-xxxxxxxx").ip).not.toBe(anonymousLimitKeys("198.51.100.7", "a", "salt-two-xxxxxxxx").ip);
  });

  it("sets an http-only, same-site cookie, secure in production", () => {
    const header = anonymousCookieHeader("AbCdEfGhIjKlMnOpQrStUv", true);
    expect(header).toContain(`${ANON_COOKIE_NAME}=AbCdEfGhIjKlMnOpQrStUv`);
    expect(header).toMatch(/HttpOnly/);
    expect(header).toMatch(/SameSite=Lax/);
    expect(header).toMatch(/Secure/);
    expect(anonymousCookieHeader("AbCdEfGhIjKlMnOpQrStUv", false)).not.toMatch(/Secure/);
  });
});
