import { describe, expect, it } from "vitest";
import { hasOwnershipCode, ownershipCode } from "@/lib/ownership";

const NOW = Date.UTC(2026, 11, 31, 12);
const DAY = 86_400_000;
const code = ownershipCode("Dev", "remove", "secret", NOW);
const has = (text: string, username = "dev", action: "remove" | "restore" = "remove", now = NOW) => hasOwnershipCode([text], username, action, "secret", now);

describe("ownership codes", () => {
  it("are found inside a longer bio, whatever the username's case", () => {
    expect(has(`Building things. ${code} :)`)).toBe(true);
    expect(has("Building things.")).toBe(false);
    expect(hasOwnershipCode([], "dev", "remove", "secret", NOW)).toBe(false);
  });

  it("work today and tomorrow only", () => {
    expect(has(code, "dev", "remove", NOW + DAY)).toBe(true);
    expect(has(code, "dev", "remove", NOW + 2 * DAY)).toBe(false);
  });

  it("work for one account and one action only", () => {
    expect(has(code, "someone-else")).toBe(false);
    expect(has(code, "dev", "restore")).toBe(false);
  });
});
