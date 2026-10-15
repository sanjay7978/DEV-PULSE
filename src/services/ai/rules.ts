import type { TechCategory } from "@/engine";
import type { CitedStrength, RecruiterInsights } from "@/types";
import type { InsightsInput } from "./types";

/**
 * Deterministic insights built only from engine output. Used when no LLM is
 * configured, the daily AI budget is spent, or every provider failed, and to
 * top up strengths when grounding removed too many. Never invents anything.
 */

const LABELS: Record<TechCategory, string> = {
  frontend: "Frontend",
  backend: "Backend",
  database: "Databases",
  devops: "DevOps & deployment",
  ai: "AI / ML",
  testing: "Automated testing",
};

const ROLE_RULES: Array<{ role: string; when: (c: Record<TechCategory, string[]>) => boolean }> = [
  { role: "Full-Stack Engineer", when: (c) => c.frontend.length > 0 && c.backend.length > 0 },
  { role: "Frontend Engineer", when: (c) => c.frontend.length >= 2 },
  { role: "Backend Engineer", when: (c) => c.backend.length > 0 && c.database.length > 0 },
  { role: "AI / ML Engineer", when: (c) => c.ai.length >= 2 },
  { role: "DevOps / Platform Engineer", when: (c) => c.devops.length >= 3 },
];

export interface RuleBasedInsights extends RecruiterInsights {
  summary: string;
}

export function ruleBasedStrengths({ engine }: InsightsInput): CitedStrength[] {
  const reposFor = (names: string[]) => {
    const repos = engine.technologies
      .filter((technology) => names.includes(technology.name))
      .flatMap((technology) => technology.evidence.map((item) => item.repo));
    // Order by the engine's evidence ranking.
    return engine.topRepos.filter((repo) => repos.includes(repo)).slice(0, 3);
  };

  const languages = Object.keys(engine.languageShare).filter((language) =>
    engine.technologies.some((technology) => technology.name === language),
  ).slice(0, 3);

  const covered = (Object.keys(LABELS) as TechCategory[])
    .map((category) => ({ category, names: engine.techByCategory[category] }))
    .filter((entry) => entry.names.length > 0)
    .sort((a, b) => b.names.length - a.names.length);

  return [
    ...(languages.length > 0 ? [{ text: `Languages: ${languages.join(", ")}`, repos: reposFor(languages) }] : []),
    ...covered.map((entry) => ({ text: `${LABELS[entry.category]}: ${entry.names.slice(0, 4).join(", ")}`, repos: reposFor(entry.names) })),
  ]
    .filter((strength) => strength.repos.length > 0)
    .slice(0, 5);
}

export function buildRuleBasedInsights(input: InsightsInput): RuleBasedInsights {
  const { profile, engine } = input;
  const covered = (Object.keys(LABELS) as TechCategory[]).filter((category) => engine.techByCategory[category].length > 0);
  const uncovered = (Object.keys(LABELS) as TechCategory[]).filter((category) => engine.techByCategory[category].length === 0);
  // Programming languages only (markup like HTML/CSS/EJS isn't a "language" technology).
  const topLanguages = Object.keys(engine.languageShare)
    .filter((language) => engine.technologies.some((technology) => technology.name === language))
    .slice(0, 3);
  const original = engine.repoStats.original;

  const languagePhrase = topLanguages.length > 0 ? `, mostly in ${topLanguages.join(", ")}` : "";
  const coveragePhrase = covered.length > 0 ? ` Code-backed technologies span ${covered.map((key) => LABELS[key]).join(", ")}.` : "";
  const top = engine.topRepos.slice(0, 3);

  return {
    summary: `${profile.name ?? profile.login} has ${original} original public ${original === 1 ? "repository" : "repositories"}${languagePhrase}.${coveragePhrase}`,
    strengths: ruleBasedStrengths(input),
    limitedEvidence: uncovered.slice(0, 4).map((key) => `${LABELS[key]}: no code-backed evidence detected`),
    projectInsights: [
      top.length > 0 ? `The repositories with the most evidence are ${top.join(", ")}.` : "No repositories with substantial evidence were found.",
      ...engine.categories.map((category) => `${category.label}: ${category.score}/${category.max}.`),
      "This summary was generated from DevPulse's scoring signals without an AI model.",
    ].join(" "),
    recommendedRoles: ROLE_RULES.filter((rule) => rule.when(engine.techByCategory)).slice(0, 3).map((rule) => rule.role),
    profileAssessment: `Rule-based overview: intelligence score ${engine.score}/100 across ${engine.repoStats.total} public repositories (${original} original).`,
  };
}
