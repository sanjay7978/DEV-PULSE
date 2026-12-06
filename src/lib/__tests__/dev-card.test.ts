import { describe, expect, it } from "vitest";
import demoReport from "@/lib/__tests__/fixtures/sample-report.json";
import { CARD_WEEKS, cardId, devCard, LEGENDARY_PRACTICE_REPOS, practiceRepos, RARITY_BY_LEVEL, rarityFor } from "@/lib/dev-card";
import { scoreLevel } from "@/lib/score-level";
import { analysisResultSchema } from "@/lib/schemas";

const demo = analysisResultSchema.parse(demoReport);

describe("rarity", () => {
  it("follows the score bands", () => {
    expect(rarityFor(10, 0).tier).toBe("common");
    expect(rarityFor(40, 0).tier).toBe("uncommon");
    expect(rarityFor(60, 0).tier).toBe("rare");
    expect(rarityFor(75, 0).tier).toBe("epic");
  });

  it("uses the same boundaries as the score levels", () => {
    for (let score = 0; score <= 100; score += 1) {
      const level = scoreLevel(score);
      const expected = RARITY_BY_LEVEL[level.id] === "legendary" ? "epic" : RARITY_BY_LEVEL[level.id];
      expect(rarityFor(score, 0).tier).toBe(expected);
      expect(rarityFor(score, 0).reason.startsWith(level.label)).toBe(true);
    }
  });

  it("makes Legendary need tests with CI in several original repos, not just a 90+ score", () => {
    expect(rarityFor(95, LEGENDARY_PRACTICE_REPOS - 1).tier).toBe("epic");
    expect(rarityFor(95, LEGENDARY_PRACTICE_REPOS - 1).reason).toContain("Legendary also needs");
    expect(rarityFor(95, LEGENDARY_PRACTICE_REPOS).tier).toBe("legendary");
  });
});

describe("devCard", () => {
  const card = devCard(demo);

  it("takes every number from the report", () => {
    expect(card.score).toBe(demo.score);
    expect(card.stats).toHaveLength(demo.scoring.categories.length);
    for (const stat of card.stats) {
      const category = demo.scoring.categories.find((item) => item.id === stat.id)!;
      expect(stat.value).toBe(Math.round((category.score / category.max) * 100));
    }
    expect(card.rarity.tier).toBe(rarityFor(demo.score, practiceRepos(demo)).tier);
    expect(card.types[0]?.language).toBe("TypeScript");
    expect(card.types.length).toBeLessThanOrEqual(3);
    expect(card.back.originalRepos).toBe(demo.repoStats.original);
    expect(card.back.practiceRepos).toBe(practiceRepos(demo));
    expect(card.calendar?.length).toBe(CARD_WEEKS);
  });

  it("only turns code-backed technologies into abilities", () => {
    const strong = new Set(demo.technologies.filter((technology) => technology.strength === "strong").map((technology) => technology.name));
    expect(card.abilities.length).toBeGreaterThan(0);
    expect(card.abilities.length).toBeLessThanOrEqual(2);
    for (const ability of card.abilities) expect(strong.has(ability.name)).toBe(true);
  });

  it("never credits README-only mentions, however many repos name them", () => {
    const stuffed = {
      ...demo,
      technologies: [...demo.technologies, { name: "Kubernetes", category: "devops" as const, strength: "weak" as const, repos: Array.from({ length: 50 }, (_, index) => `repo-${index}`) }],
    };
    expect(devCard(stuffed).abilities.map((ability) => ability.name)).not.toContain("Kubernetes");
  });

  it("picks an original repo as the signature project", () => {
    const original = new Set(demo.projects.filter((project) => project.classification === "original").map((project) => project.name));
    expect(card.signature && original.has(card.signature.name)).toBe(true);
  });

  it("has a stable id that changes with a new analysis", () => {
    expect(cardId("Someone", "2026-10-15T00:00:00Z")).toBe(cardId("someone", "2026-10-15T00:00:00Z"));
    expect(cardId("someone", "2026-10-15T00:00:00Z")).not.toBe(cardId("someone", "2026-10-16T00:00:00Z"));
    expect(card.cardId).toMatch(/^[0-9A-Z]{6}$/);
  });

  it("still makes a valid card for an empty profile", () => {
    const empty = devCard({ ...demo, activity: null, projects: [], technologies: [], languageShare: {} });
    expect(empty.types).toEqual([]);
    expect(empty.calendar).toBeNull();
    expect(empty.abilities).toEqual([]);
    expect(empty.signature).toBeNull();
    expect(empty.archetype).toBeTruthy();
  });
});
