import { describe, expect, it } from "vitest";
import { paletteCommands } from "@/lib/command-palette";
import { firstTabOf, isReportTabId, modeOfTab, REPORT_MODES, REPORT_TABS, tabFromHash, urlForTab } from "@/lib/report-tabs";

describe("report tabs", () => {
  it("reads a tab from the URL hash, ignoring other anchors", () => {
    expect(tabFromHash("#job-fit")).toBe("job-fit");
    expect(tabFromHash("#Projects")).toBe("projects");
    expect(tabFromHash("")).toBeNull();
    expect(tabFromHash("#sample")).toBeNull();
    expect(tabFromHash("#main")).toBeNull();
  });

  it("writes the tab into the URL without touching the query", () => {
    expect(urlForTab("https://x.dev/dashboard?u=dev&role=backend", "skills")).toBe("https://x.dev/dashboard?u=dev&role=backend#skills");
    expect(urlForTab("https://x.dev/report/dev#chat", "overview")).toBe("https://x.dev/report/dev");
  });

  it("has unique ids", () => {
    expect(new Set(REPORT_TABS.map((tab) => tab.id)).size).toBe(REPORT_TABS.length);
    expect(isReportTabId("resume")).toBe(true);
    expect(isReportTabId("settings")).toBe(false);
  });
});

describe("retired tabs", () => {
  it("open the tab that took their place, and object keys aren't tabs", () => {
    expect(tabFromHash("#achievements")).toBe("showcase");
    expect(tabFromHash("#constructor")).toBeNull();
  });
});

describe("report modes", () => {
  it("puts every tab in exactly one mode", () => {
    const all = REPORT_MODES.flatMap((mode) => [...mode.tabs]);
    expect(new Set(all).size).toBe(all.length);
    expect([...all].sort()).toEqual(REPORT_TABS.map((tab) => tab.id).sort());
  });

  it("derives the mode from a tab and opens a mode on its first tab", () => {
    expect(REPORT_MODES[0].id).toBe("profile");
    expect(modeOfTab("overview")).toBe("profile");
    expect(modeOfTab("projects")).toBe("profile");
    expect(modeOfTab("job-fit")).toBe("hire");
    expect(modeOfTab("chat")).toBe("learn");
    expect(modeOfTab("showcase")).toBe("share");
    expect(firstTabOf("profile")).toBe("overview");
    expect(firstTabOf("hire")).toBe("job-fit");
    expect(firstTabOf("learn")).toBe("code");
    expect(firstTabOf("share")).toBe("showcase");
  });
});

describe("command palette", () => {
  const ids = (query: string, onReport = false) => paletteCommands(query, { onReport }).map((command) => command.id);

  it("offers every page and the theme when empty, and tabs only on a report", () => {
    expect(ids("")).toEqual(["go-/", "go-/dashboard", "go-/compare", "go-/shortlist", "go-/resume-check", "go-/roadmap", "go-/trust", "features", "theme"]);
    expect(ids("fool the engine")).toEqual(["go-/trust"]);
    expect(ids("skill gap")).toEqual(["go-/roadmap"]);
    expect(ids("", true).filter((id) => id.startsWith("tab-"))).toHaveLength(REPORT_TABS.length);
  });

  it("offers 'analyze' for anything that looks like a username, after any page or tab it matches", () => {
    expect(paletteCommands("@torvalds", { onReport: false })).toEqual([{ id: "analyze", kind: "analyze", username: "torvalds", label: "Analyze @torvalds", hint: "Open their report" }]);
    expect(ids("projects", true)).toEqual(["tab-projects", "analyze"]);
    expect(ids("not a username!")).not.toContain("analyze");
  });

  it("offers Year in code once, under its old names too, and only where a report is on the page", () => {
    expect(ids("wrapped")).not.toContain("story");
    for (const query of ["year in code", "wrapped", "origin story"]) {
      expect(paletteCommands(query, { onReport: true, story: "/report/x/story" }).filter((command) => command.label.includes("Year in code")).map((command) => command.id)).toEqual(["story"]);
    }
  });

  it("offers the three-way match only where the job form is on the page", () => {
    expect(ids("three way")).not.toContain("three-way");
    expect(paletteCommands("resume job", { onReport: true, threeWay: true }).map((command) => command.id)).toContain("three-way");
  });

  it("offers the AI viva only where it's on the page", () => {
    expect(ids("viva")).not.toContain("viva");
    // The retired mock interview and question list lead here too.
    for (const query of ["viva", "mock interview", "interview questions", "practice out loud"]) {
      expect(paletteCommands(query, { onReport: true, viva: true }).map((command) => command.id)).toContain("viva");
    }
  });

  it("offers the Repo X-ray only where a report can draw one", () => {
    expect(ids("x-ray")).not.toContain("xray");
    for (const query of ["x-ray", "xray", "architecture"]) {
      expect(paletteCommands(query, { onReport: true, xray: true }).map((command) => command.id)).toContain("xray");
    }
  });

  it("offers the score timeline only where it's on the page", () => {
    expect(ids("score timeline")).not.toContain("timeline");
    expect(paletteCommands("what changed", { onReport: true, timeline: true }).map((command) => command.id)).toContain("timeline");
  });

  it("offers the recruiter link only where its dialog is mounted", () => {
    expect(ids("recruiter link")).not.toContain("recruiter");
    expect(paletteCommands("recruiter", { onReport: true, recruiter: true }).map((command) => command.id)).toContain("recruiter");
  });

  it("offers Fix my profile only where the plan is on the page", () => {
    expect(ids("fix my profile")).not.toContain("fix");
    expect(paletteCommands("fix my profile", { onReport: true, fix: true }).map((command) => command.id)).toContain("fix");
  });

  it("matches on keywords, every word", () => {
    expect(ids("cv")).toContain("go-/resume-check");
    expect(ids("dark mode")).toContain("theme");
    expect(ids("job", true)).toContain("tab-job-fit");
    expect(ids("job", true)).not.toContain("tab-chat");
  });
});
