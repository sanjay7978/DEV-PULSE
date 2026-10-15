import { describe, expect, it } from "vitest";
import { sortedLanguages, topProgrammingLanguages } from "@/lib/languages";

// Simulates Postgres JSONB, which stores object keys in its own order (shorter keys first).
const jsonbOrdered = { C: 2.1, CSS: 1.5, EJS: 0.9, HTML: 3, Python: 70, TypeScript: 20.5 };

describe("language helpers", () => {
  it("sort by share regardless of key order", () => {
    expect(sortedLanguages(jsonbOrdered).map(([language]) => language)).toEqual(["Python", "TypeScript", "HTML", "C", "CSS", "EJS"]);
  });

  it("return only programming languages, largest first", () => {
    const technologies = ["Python", "TypeScript", "C"].map((name) => ({ name, category: "language" }));
    expect(topProgrammingLanguages({ languageShare: jsonbOrdered, technologies })).toEqual(["Python", "TypeScript", "C"]);
  });
});
