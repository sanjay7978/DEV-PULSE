import { describe, expect, it } from "vitest";
import { findUngroundedTechnologies } from "../grounding";

describe("findUngroundedTechnologies", () => {
  it("flags technologies that were not detected", () => {
    expect(findUngroundedTechnologies("Strong React and Kubernetes experience", ["React"])).toEqual(["Kubernetes"]);
  });

  it("accepts aliases of allowed technologies", () => {
    expect(findUngroundedTechnologies("Built APIs with ExpressJS and Postgres", ["Express.js", "PostgreSQL"])).toEqual([]);
  });

  it("flags languages and extra terms outside the rule table", () => {
    expect(findUngroundedTechnologies("Writes Rust services on Azure", ["TypeScript"])).toEqual(["Azure", "Rust"]);
  });

  it("does not flag ordinary English words", () => {
    expect(findUngroundedTechnologies("They express ideas clearly and go further in spring.", [])).toEqual([]);
  });
});
