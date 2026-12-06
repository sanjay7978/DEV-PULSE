import { describe, expect, it } from "vitest";
import demoReport from "@/lib/__tests__/fixtures/sample-report.json";
import { achievements, achievementSummary } from "@/lib/achievements";
import { placeholderCard, README_CARD_KINDS, readmeCardData, renderReadmeCard, type ReadmeCardTheme } from "@/lib/readme-cards";
import { analysisResultSchema } from "@/lib/schemas";
import { wrappedStats } from "@/lib/wrapped";

const demo = analysisResultSchema.parse(demoReport);
const data = readmeCardData(demo);
const THEMES: ReadmeCardTheme[] = ["dark", "light", "transparent"];

/** Tags balance, there's one root <svg>, and no raw < or & leaks into text. */
function wellFormed(svg: string) {
  expect(svg.startsWith("<svg")).toBe(true);
  expect(svg.trim().endsWith("</svg>")).toBe(true);
  expect(svg.match(/<svg[\s>]/g)!.length).toBe(svg.match(/<\/svg>/g)!.length);
  const stack: string[] = [];
  for (const [, closing, name, selfClosing] of svg.matchAll(/<(\/?)([a-zA-Z][\w-]*)[^>]*?(\/?)>/g)) {
    if (selfClosing) continue;
    if (closing) expect(stack.pop()).toBe(name);
    else stack.push(name);
  }
  expect(stack).toEqual([]);
  expect(svg).not.toMatch(/&(?!amp;|lt;|gt;|quot;|apos;|#)/);
}

describe("README cards", () => {
  it("render well-formed SVG for every card and theme", () => {
    for (const kind of README_CARD_KINDS) for (const theme of THEMES) wellFormed(renderReadmeCard(kind, data, theme));
  });

  it("show numbers from the report", () => {
    const wrapped = wrappedStats(demo);
    const summary = achievementSummary(achievements(demo));
    expect(renderReadmeCard("stats", data, "dark")).toContain(`>${demo.score}<`);
    expect(renderReadmeCard("stats", data, "dark")).toContain(`${summary.points} / ${summary.maxPoints}`);
    expect(renderReadmeCard("streak", data, "dark")).toContain(`${wrapped.longestStreak?.length ?? 0} days`);
    expect(data.technologies).toBe(demo.technologies.filter((technology) => technology.strength === "strong" && technology.category !== "language").length);
  });

  it("only list technologies proven in code on the skills card", () => {
    const stuffed = { ...demo, technologies: [...demo.technologies, { name: "Kubernetes", category: "devops" as const, strength: "weak" as const, repos: Array.from({ length: 40 }, (_, index) => `r${index}`) }] };
    expect(renderReadmeCard("skills", readmeCardData(stuffed), "dark")).not.toContain("Kubernetes");
  });

  it("escape names", () => {
    const tricky = { ...data, name: `<script>"Tom & 'Jerry'"</script>`, skills: [{ name: "C<++>&", repos: 2 }] };
    for (const kind of README_CARD_KINDS) {
      const svg = renderReadmeCard(kind, tricky, "light");
      expect(svg).not.toContain("<script>");
      wellFormed(svg);
    }
  });

  it("stop animating under reduced motion", () => {
    for (const kind of README_CARD_KINDS) expect(renderReadmeCard(kind, data, "dark")).toContain("prefers-reduced-motion:reduce");
  });

  it("have a placeholder for every card", () => {
    for (const kind of README_CARD_KINDS) {
      const svg = placeholderCard(kind, "someone", "dark");
      wellFormed(svg);
      expect(svg).toContain("Not analyzed on DevPulse yet");
    }
  });
});
