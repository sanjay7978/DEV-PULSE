import { ROLE_PRESETS, scoreForRole } from "@/engine/roles";
import type { ScoreCategoryId } from "@/engine/types";
import { buildConstellation } from "@/lib/constellation";
import { topProgrammingLanguages } from "@/lib/languages";
import type { AnalysisResult } from "@/lib/schemas";
import { wrappedStats } from "@/lib/wrapped";

/**
 * The developer trading card: a collectible summary of a report. Pure and
 * deterministic, like Wrapped. Every value on the card comes from the report;
 * nothing is invented, and nothing comes from AI.
 */

export const RARITY_TIERS = ["common", "uncommon", "rare", "epic", "legendary"] as const;
export type RarityTier = (typeof RARITY_TIERS)[number];

export const RARITY_LABELS: Record<RarityTier, string> = {
  common: "Common",
  uncommon: "Uncommon",
  rare: "Rare",
  epic: "Epic",
  legendary: "Legendary",
};

/** Legendary needs this many original repos with both tests and CI, on top of a 90+ score. */
export const LEGENDARY_PRACTICE_REPOS = 3;

const STAT_LABELS: Record<ScoreCategoryId, { short: string; label: string }> = {
  repositoryQuality: { short: "QUA", label: "Repository quality" },
  projectComplexity: { short: "CPX", label: "Project complexity" },
  skillDiversity: { short: "DIV", label: "Skill diversity" },
  activity: { short: "ACT", label: "Activity" },
  engineeringPractices: { short: "ENG", label: "Engineering practices" },
};

/** A specialised role must beat the general score by this much to be the card's class. */
const ROLE_MARGIN = 3;

export type CardReport = Pick<
  AnalysisResult,
  "profile" | "score" | "scoring" | "skillCoverage" | "technologies" | "languageShare" | "projects" | "activity" | "repositories" | "meta"
>;

export interface DevCard {
  name: string;
  username: string;
  avatarUrl: string;
  score: number;
  scoringVersion: string;
  year: number;
  /** The top programming language; `color` is the constellation's star colour (1–5) or null. */
  type: { language: string; color: number | null } | null;
  role: string;
  archetype: string;
  stats: Array<{ id: ScoreCategoryId; short: string; label: string; value: number }>;
  abilities: Array<{ name: string; repos: number }>;
  signature: { name: string; commits: number; tests: boolean; ci: boolean } | null;
  rarity: { tier: RarityTier; label: string; reason: string };
  cardId: string;
}

/** Original repos with both automated tests and CI. */
export function practiceRepos(report: Pick<CardReport, "projects">): number {
  return report.projects.filter((project) => project.classification === "original" && project.practices.tests && project.practices.ci).length;
}

export function rarityFor(score: number, practices: number): { tier: RarityTier; label: string; reason: string } {
  const tier = (t: RarityTier, reason: string) => ({ tier: t, label: RARITY_LABELS[t], reason });
  if (score >= 90 && practices >= LEGENDARY_PRACTICE_REPOS) return tier("legendary", `Score 90+ and tests with CI in ${practices} original repos`);
  if (score >= 90) return tier("epic", `Score 90+; Legendary also needs tests with CI in ${LEGENDARY_PRACTICE_REPOS} original repos`);
  if (score >= 75) return tier("epic", "Score 75–89");
  if (score >= 60) return tier("rare", "Score 60–74");
  if (score >= 40) return tier("uncommon", "Score 40–59");
  return tier("common", "Score under 40");
}

/** A short, stable id from the username and the analysis time: a new analysis is a new card. */
export function cardId(username: string, analyzedAt: string): string {
  let hash = 2166136261;
  for (const char of `${username.toLowerCase()}|${analyzedAt}`) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return (hash >>> 0).toString(36).toUpperCase().padStart(6, "0").slice(-6);
}

/** The class: the specialised role that clearly beats the general score, else Generalist. */
export function cardRole(report: Pick<CardReport, "scoring" | "skillCoverage">): string {
  const input = { categories: report.scoring.categories, skillCoverage: report.skillCoverage };
  const general = scoreForRole(input, "general").score;
  const best = (["frontend", "backend", "ml"] as const)
    .map((role) => ({ role, score: scoreForRole(input, role).score }))
    .sort((a, b) => b.score - a.score)[0];
  return best.score >= general + ROLE_MARGIN ? ROLE_PRESETS[best.role].label : "Generalist";
}

export function devCard(report: CardReport): DevCard {
  const language = topProgrammingLanguages(report, 1)[0] ?? null;
  const sky = language ? buildConstellation(report) : null;
  const color = sky?.languages.find((entry) => entry.name === language)?.color ?? null;

  const abilities = report.technologies
    .filter((technology) => technology.strength === "strong" && technology.category !== "language")
    .sort((a, b) => b.repos.length - a.repos.length || a.name.localeCompare(b.name))
    .slice(0, 2)
    .map((technology) => ({ name: technology.name, repos: technology.repos.length }));

  const signature =
    report.projects
      .filter((project) => project.classification === "original" && (project.authoredShare ?? 1) >= 0.75)
      .sort((a, b) => (b.commits ?? 0) - (a.commits ?? 0) || a.name.localeCompare(b.name))
      .map((project) => ({ name: project.name, commits: project.commits ?? 0, tests: project.practices.tests, ci: project.practices.ci }))[0] ?? null;

  return {
    name: report.profile.name ?? report.profile.username,
    username: report.profile.username,
    avatarUrl: report.profile.avatarUrl,
    score: report.score,
    scoringVersion: report.scoring.version,
    year: new Date(report.meta.analyzedAt).getUTCFullYear(),
    type: language ? { language, color } : null,
    role: cardRole(report),
    archetype: wrappedStats(report).archetype.title,
    stats: report.scoring.categories.map((category) => ({
      id: category.id,
      ...STAT_LABELS[category.id],
      value: category.max > 0 ? Math.round((category.score / category.max) * 100) : 0,
    })),
    abilities,
    signature,
    rarity: rarityFor(report.score, practiceRepos(report)),
    cardId: cardId(report.profile.username, report.meta.analyzedAt),
  };
}

/** Opens the card reveal mounted on this page. */
export const OPEN_CARD_EVENT = "devpulse:open-card";
export function openCard(): void {
  window.dispatchEvent(new Event(OPEN_CARD_EVENT));
}
