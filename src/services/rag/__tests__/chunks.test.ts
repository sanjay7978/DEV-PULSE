import { describe, expect, it } from "vitest";
import demoReport from "@/lib/__tests__/fixtures/sample-report.json";
import { analysisResultSchema } from "@/lib/schemas";
import {
  buildChunks,
  factChunks,
  MAX_CHUNK_CHARS,
  MAX_CHUNKS_PER_REPO,
  readmeChunks,
  readmeRepos,
  reciprocalRankFusion,
  stripMarkdownNoise,
} from "@/services/rag/chunks";

const demo = analysisResultSchema.parse(demoReport);
const section = (title: string, words = 40) => `## ${title}\n\n${Array.from({ length: words }, (_, index) => `word${index}`).join(" ")}\n`;

describe("readmeChunks", () => {
  it("splits by heading and keeps the heading", () => {
    const chunks = readmeChunks("demo", `# Demo\n\n${section("Features")}${section("Architecture")}`);
    expect(chunks.map((chunk) => chunk.heading)).toEqual(["Features", "Architecture"]);
    expect(chunks.every((chunk) => chunk.kind === "readme" && chunk.repo === "demo")).toBe(true);
  });

  it("caps chunk length and chunks per repo", () => {
    const long = `## Wall\n\n${"lorem ipsum dolor sit amet ".repeat(400)}`;
    const chunks = readmeChunks("demo", long + Array.from({ length: 20 }, (_, index) => section(`S${index}`)).join(""));
    expect(chunks.length).toBe(MAX_CHUNKS_PER_REPO);
    for (const chunk of chunks) expect(chunk.text.length).toBeLessThanOrEqual(MAX_CHUNK_CHARS);
  });

  it("drops tiny sections, badges, images, and HTML; strips control characters and angle brackets", () => {
    const chunks = readmeChunks(
      "demo",
      `[![build](https://x/badge.svg)](https://x)\n<p align="center"><img src="logo.png"></p>\n## Tiny\nok\n## Real\nThis section explains the system design in enough words to be kept.‮ <script>alert(1)</script>\n`,
    );
    expect(chunks).toHaveLength(1);
    expect(chunks[0].heading).toBe("Real");
    expect(chunks[0].text).not.toMatch(/[<>‮]/);
    expect(chunks[0].text).not.toContain("badge.svg");
  });

  it("keeps link text but not link targets", () => {
    expect(stripMarkdownNoise("See [the docs](https://example.com/docs).")).toBe("See the docs.");
    expect(stripMarkdownNoise("**BakeryMate** is a __beginner__ project with 2**3 math")).toBe("BakeryMate is a beginner project with 2**3 math");
  });
});

describe("factChunks", () => {
  const facts = factChunks(demo);

  it("starts with a profile summary built only from DevPulse's own analysis", () => {
    expect(facts[0]).toMatchObject({ kind: "fact", repo: null, heading: "Profile summary" });
    expect(facts[0].text).toContain(`DevPulse score ${demo.score}/100`);
    expect(facts[0].text).toContain("Mentioned only in READMEs or topics");
  });

  it("has one chunk per score category and per repository", () => {
    expect(facts.filter((chunk) => chunk.heading?.startsWith("Score: "))).toHaveLength(demo.scoring.categories.length);
    for (const repo of demo.repositories) expect(facts.some((chunk) => chunk.kind === "fact" && chunk.repo === repo.name)).toBe(true);
  });

  it("indexes repo descriptions as self-reported, never as facts", () => {
    const described = demo.repositories.find((repo) => repo.description);
    expect(described).toBeDefined();
    const fact = facts.find((chunk) => chunk.kind === "fact" && chunk.repo === described!.name)!;
    expect(fact.text).not.toContain(described!.description!.slice(0, 30));
    expect(facts.some((chunk) => chunk.kind === "readme" && chunk.repo === described!.name && chunk.heading === "Repository description")).toBe(true);
  });
});

describe("buildChunks", () => {
  it("adds README chunks for counted repos only", () => {
    const counted = readmeRepos(demo);
    const readmes = new Map([
      [counted[0], section("About this project")],
      ["some-fork-not-counted", section("Ignored")],
    ]);
    const chunks = buildChunks(demo, readmes);
    const readme = chunks.filter((chunk) => chunk.kind === "readme" && chunk.heading !== "Repository description");
    expect(readme.map((chunk) => chunk.repo)).toEqual([counted[0]]);
  });
});

describe("reciprocalRankFusion", () => {
  it("rewards items ranked well by both retrievers", () => {
    const fused = reciprocalRankFusion([
      [3, 1, 2],
      [1, 4],
    ]);
    expect(fused[0].id).toBe(1);
    expect(fused.map((item) => item.id).sort()).toEqual([1, 2, 3, 4]);
  });

  it("handles an empty retriever", () => {
    expect(reciprocalRankFusion([[], [5, 6]]).map((item) => item.id)).toEqual([5, 6]);
  });
});
