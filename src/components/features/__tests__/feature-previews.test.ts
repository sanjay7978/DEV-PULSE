import { describe, expect, it } from "vitest";
import { FEATURES, sectionOf } from "@/lib/features";
import { FEATURE_PREVIEWS, hasPreview } from "../feature-previews";

describe("feature previews", () => {
  it("has a preview for every feature that belongs to a section", () => {
    for (const feature of FEATURES.filter((item) => sectionOf(item) !== null)) expect(hasPreview(feature.id), feature.id).toBe(true);
  });

  it("only previews real features", () => {
    const ids = new Set(FEATURES.map((feature) => feature.id));
    for (const id of Object.keys(FEATURE_PREVIEWS)) expect(ids.has(id), id).toBe(true);
  });
});
