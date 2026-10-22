import { describe, expect, it } from "vitest";
import { safeNextPath } from "@/lib/google-oauth";

describe("safeNextPath", () => {
  it.each(["/invite/abc", "/w/acme/settings", "/shortlist?u=a,b&role=backend", "/"])("allows %s", (path) => {
    expect(safeNextPath(path)).toBe(path);
  });

  it.each([
    null,
    "",
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "\\\\evil.example",
    "javascript:alert(1)",
    "/\tevil",
    "/\nSet-Cookie:x",
    `/${"a".repeat(600)}`,
  ])("rejects %j", (path) => {
    expect(safeNextPath(path)).toBeNull();
  });

  it("keeps percent-encoded control characters encoded (harmless inside a path)", () => {
    expect(safeNextPath("/%0d%0aSet-Cookie:x")).toBe("/%0d%0aSet-Cookie:x");
  });

  it("drops the fragment", () => {
    expect(safeNextPath("/w/acme#members")).toBe("/w/acme");
  });
});
