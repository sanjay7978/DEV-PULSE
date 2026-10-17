import { describe, expect, it } from "vitest";
import { escapeXml, renderBadge, textWidth } from "@/lib/badge";

const components = [
  { label: "Repository quality", score: 22, max: 30 },
  { label: "Project complexity", score: 21, max: 25 },
];

describe("renderBadge", () => {
  it("renders a flat badge with the score and an accessible title", () => {
    const svg = renderBadge({ username: "octocat", score: 75, style: "flat", theme: "light" });
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).toContain(">75/100<");
    expect(svg).toContain('aria-label="DevPulse score for @octocat: 75 out of 100"');
    expect(svg).not.toMatch(/<script|on\w+=/i);
  });

  it("widens the flat badge for longer labels", () => {
    const width = (svg: string) => Number(/width="(\d+)"/.exec(svg)?.[1]);
    const plain = renderBadge({ username: "a", score: 75, style: "flat", theme: "light" });
    const role = renderBadge({ username: "a", score: 75, roleLabel: "Backend", style: "flat", theme: "light" });
    expect(width(role)).toBeGreaterThan(width(plain));
    expect(role).toContain("DevPulse · Backend");
  });

  it("shows a placeholder when the profile hasn't been analyzed", () => {
    expect(renderBadge({ username: "octocat", score: null, style: "flat", theme: "dark" })).toContain(">not analyzed<");
    expect(renderBadge({ username: "octocat", score: null, style: "card", theme: "dark" })).toContain("Not analyzed yet");
  });

  it("renders card bars clamped to their maximum", () => {
    const svg = renderBadge({ username: "octocat", score: 75, components: [...components, { label: "Odd", score: 99, max: 10 }], style: "card", theme: "dark" });
    expect(svg).toContain("Repository quality");
    expect(svg).toContain("22/30");
    expect(svg).toContain("Strong public evidence");
    const widths = [...svg.matchAll(/width="(\d+)" height="6"/g)].map((match) => Number(match[1]));
    expect(Math.max(...widths)).toBeLessThanOrEqual(150);
  });

  it("escapes every dynamic value", () => {
    const svg = renderBadge({ username: "<x>", score: 1, components: [{ label: "a&b\"<script>", score: 1, max: 2 }], roleLabel: "R&D", style: "card", theme: "light" });
    expect(svg).not.toContain("<script>");
    expect(svg).toContain("a&amp;b&quot;&lt;script&gt;");
    expect(svg).toContain("@&lt;x&gt;");
    expect(escapeXml(`'"&<>`)).toBe("&apos;&quot;&amp;&lt;&gt;");
  });

  it("estimates wider text for wider strings", () => {
    expect(textWidth("mmmm")).toBeGreaterThan(textWidth("iiii"));
  });
});
