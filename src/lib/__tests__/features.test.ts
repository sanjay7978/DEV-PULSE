import { describe, expect, it } from "vitest";
import { paletteCommands } from "@/lib/command-palette";
import { FEATURE_SECTIONS, FEATURES, featuresInSection, isActive, navItems, pageFeatures, reportFeatures, sectionOf } from "@/lib/features";
import { REPORT_TABS, SIGNED_IN_TABS } from "@/lib/report-tabs";

describe("feature registry", () => {
  it("has unique ids, and every feature says where it goes", () => {
    expect(new Set(FEATURES.map((feature) => feature.id)).size).toBe(FEATURES.length);
    for (const feature of pageFeatures()) expect(feature.href).toMatch(/^\//);
    for (const feature of reportFeatures()) expect(feature.action.type).toBeTruthy();
  });

  it("puts every tool in exactly one showcase section, and leaves the site pages out", () => {
    for (const feature of reportFeatures()) expect(sectionOf(feature)).not.toBeNull();
    for (const feature of navItems("workspace", true)) expect(sectionOf(feature)).not.toBeNull();
    for (const feature of navItems("explore", true)) expect(sectionOf(feature)).toBeNull();
    const all = FEATURE_SECTIONS.flatMap((section) => featuresInSection(section.id).map((feature) => feature.id));
    expect(new Set(all).size).toBe(all.length);
    expect(all.length).toBe(FEATURES.filter((feature) => sectionOf(feature)).length);
  });

  it("uses the Hire, Learn, Share map and has merged the old ids away", () => {
    expect(FEATURE_SECTIONS.map((section) => section.id)).toEqual(["hire", "learn", "share"]);
    const ids = FEATURES.map((feature) => feature.id);
    for (const gone of ["versus", "story", "wrapped", "symphony", "roast", "achievements"]) expect(ids).not.toContain(gone);
    expect(ids).toContain("year");
  });

  it("only points report actions at real tabs", () => {
    const tabs = new Set<string>(REPORT_TABS.map((tab) => tab.id));
    for (const { action } of reportFeatures()) {
      if (action.type === "tab") expect(tabs.has(action.tab)).toBe(true);
      if (action.type === "scroll" && action.tab) expect(tabs.has(action.tab)).toBe(true);
    }
  });

  it("marks features on signed-in tabs as needing sign-in", () => {
    for (const { action, requiresAuth } of reportFeatures()) {
      if (action.type === "tab" && SIGNED_IN_TABS.includes(action.tab)) expect(requiresAuth).toBe(true);
    }
  });

  it("feeds every page to the ⌘K palette", () => {
    const go = paletteCommands("", { onReport: false }).filter((command) => command.kind === "go");
    expect(go.map((command) => (command.kind === "go" ? command.href : ""))).toEqual(pageFeatures().map((feature) => feature.href));
  });

  it("hides signed-in pages from signed-out navigation", () => {
    expect(navItems("workspace", false)).toEqual([]);
    expect(navItems("workspace", true).map((item) => item.href)).toEqual(["/dashboard", "/compare", "/shortlist", "/resume-check", "/roadmap"]);
    expect(navItems("explore", false).map((item) => item.href)).toContain("/trust");
  });

  it("matches the current page", () => {
    expect(isActive("/", "/")).toBe(true);
    expect(isActive("/", "/dashboard")).toBe(false);
    expect(isActive("/roadmap", "/roadmap/abc")).toBe(true);
    expect(isActive("/roadmap", "/roadmaps")).toBe(false);
  });
});
