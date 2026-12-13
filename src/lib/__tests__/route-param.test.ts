import { describe, expect, it } from "vitest";
import { decodeParam } from "../route-param";

describe("decodeParam", () => {
  it("decodes an encoded segment", () => {
    expect(decodeParam("octo%2Dcat")).toBe("octo-cat");
  });

  it("returns a literal percent unchanged instead of throwing", () => {
    expect(decodeParam("50%")).toBe("50%");
    expect(decodeParam("%E0%A4%A")).toBe("%E0%A4%A");
  });
});
