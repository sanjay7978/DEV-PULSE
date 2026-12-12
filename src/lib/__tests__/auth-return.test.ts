import { expect, it } from "vitest";
import { authLoginHref, authReturnPath } from "@/lib/auth-return";

it("preserves validated destinations with comparison inputs and report tabs", () => {
  for (const path of ["/compare?a=alice&b=bob&mode=battle", "/dashboard?u=alice", "/report/alice#interview", "/roadmap/example-id"]) {
    expect(authReturnPath(path)).toBe(path);
    expect(new URL(authLoginHref(path), "https://devpulse.test").searchParams.get("next")).toBe(path);
  }
});

it("ignores URLs outside the signed-in destinations", () => {
  for (const path of ["//example.com", "https://example.com", "/\\example.com", "/report/../api/auth/logout", "/%2fexample.com", "/api/auth/logout"]) {
    expect(authReturnPath(path)).toBeUndefined();
    expect(authLoginHref(path)).toBe("/api/auth/login");
  }
});
