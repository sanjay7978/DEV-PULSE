import { describe, expect, it } from "vitest";
import { codeSegments, splitCode } from "../code-text";

describe("splitCode", () => {
  it("drops backticks and remembers where the code was", () => {
    expect(splitCode("Why `parse()` in `src/a.ts`?")).toEqual({ text: "Why parse() in src/a.ts?", code: [[4, 11], [15, 23]] });
  });

  it("keeps text with an unmatched backtick as written", () => {
    expect(splitCode("it's `odd")).toEqual({ text: "it's `odd", code: [] });
  });
});

describe("codeSegments", () => {
  it("splits plain and code runs and marks what isn't typed yet", () => {
    const { text, code } = splitCode("Why `parse()` here?");
    expect(codeSegments(text, code, 6)).toEqual([
      { text: "Why ", code: false, pending: false },
      { text: "pa", code: true, pending: false },
      { text: "rse()", code: true, pending: true },
      { text: " here?", code: false, pending: true },
    ]);
  });
});
