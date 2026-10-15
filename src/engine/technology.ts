import type { RepoFacts } from "./facts";
import { COVERAGE_SATURATION, MARKUP_LANGUAGES, TECH_RULES } from "./rules";
import {
  type DetectedTechnology,
  type RepoAssessment,
  type SkillCoverage,
  TECH_CATEGORIES,
  type TechCategory,
} from "./types";

const CATEGORY_LABELS: Record<TechCategory, string> = {
  frontend: "Frontend",
  backend: "Backend",
  database: "Database",
  devops: "DevOps",
  ai: "AI/ML",
  testing: "Testing",
};

const STRONG_EVIDENCE_MIN_WEIGHT = 0.5;

/** Languages with at least this share of weighted code bytes count as skills. */
const LANGUAGE_MIN_SHARE = 3;

export function categoryLabel(category: TechCategory): string {
  return CATEGORY_LABELS[category];
}

/** Share of code bytes per language across counted repos, weighted by repo weight. 0–100, one decimal. */
export function computeLanguageShare(facts: RepoFacts[], assessments: Map<string, RepoAssessment>): Record<string, number> {
  const totals = new Map<string, number>();
  for (const item of facts) {
    const weight = assessments.get(item.repo.name)?.weight ?? 0;
    if (weight === 0) continue;
    for (const [language, bytes] of Object.entries(item.repo.languages)) {
      totals.set(language, (totals.get(language) ?? 0) + bytes * weight);
    }
  }
  const sum = [...totals.values()].reduce((total, bytes) => total + bytes, 0);
  if (sum === 0) return {};
  return Object.fromEntries(
    [...totals.entries()]
      .sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
      .slice(0, 10)
      .map(([language, bytes]) => [language, Math.round((bytes / sum) * 1_000) / 10]),
  );
}

export function detectTechnologies(
  facts: RepoFacts[],
  assessments: Map<string, RepoAssessment>,
  languageShare: Record<string, number>,
): DetectedTechnology[] {
  const byName = new Map<string, DetectedTechnology>();
  const categoryOf = new Map(TECH_RULES.map((rule) => [rule.name, rule.category]));
  categoryOf.set("GitHub Actions", "devops");

  for (const item of facts) {
    const weight = assessments.get(item.repo.name)?.weight ?? 0;
    if (weight === 0) continue;
    for (const [kind, map] of [["strong", item.strongTech], ["weak", item.weakTech]] as const) {
      for (const [name, source] of map) {
        const category = categoryOf.get(name);
        if (!category) continue;
        // Code-backed evidence only makes a technology "strong" (scored) when it
        // comes from a repo counted at >= 50%, not from tutorials or bulk uploads.
        const strength = kind === "strong" && weight >= STRONG_EVIDENCE_MIN_WEIGHT ? "strong" : "weak";
        const existing = byName.get(name) ?? { name, category, strength, evidence: [] };
        if (strength === "strong") existing.strength = "strong";
        existing.evidence.push({ repo: item.repo.name, source });
        byName.set(name, existing);
      }
    }
  }

  for (const [language, share] of Object.entries(languageShare)) {
    if (MARKUP_LANGUAGES.has(language) || share < LANGUAGE_MIN_SHARE) continue;
    const evidence = facts
      .filter((item) => (assessments.get(item.repo.name)?.weight ?? 0) > 0 && (item.repo.languages[language] ?? 0) > 0)
      .map((item) => ({ repo: item.repo.name, source: "language" as const }));
    byName.set(language, { name: language, category: "language", strength: "strong", evidence });
  }

  for (const technology of byName.values()) {
    technology.evidence.sort((a, b) => a.repo.localeCompare(b.repo) || a.source.localeCompare(b.source));
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function groupByCategory(technologies: DetectedTechnology[]): Record<TechCategory, string[]> {
  const groups = Object.fromEntries(TECH_CATEGORIES.map((category) => [category, [] as string[]])) as Record<
    TechCategory,
    string[]
  >;
  for (const technology of technologies) {
    if (technology.strength === "strong" && technology.category !== "language") {
      groups[technology.category].push(technology.name);
    }
  }
  return groups;
}

export function computeSkillCoverage(techByCategory: Record<TechCategory, string[]>): SkillCoverage[] {
  return TECH_CATEGORIES.map((category) => ({
    category,
    label: CATEGORY_LABELS[category],
    value: Math.min(100, Math.round((techByCategory[category].length / COVERAGE_SATURATION) * 100)),
  }));
}
