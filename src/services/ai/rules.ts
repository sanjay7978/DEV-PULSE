import type { RecruiterInsights, TechnologyCategories } from "@/types";
import type { InsightsInput } from "./types";

/**
 * Deterministic insights built only from computed signals. Used when no LLM is
 * configured, the daily AI budget is spent, or every provider failed — so the
 * report is always complete and never invents anything.
 */

const LABELS: Record<keyof TechnologyCategories, string> = {
  frontend: "Frontend",
  backend: "Backend",
  database: "Databases",
  devops: "DevOps & deployment",
  ai: "AI / ML",
  testing: "Automated testing",
};

const ROLE_RULES: Array<{ role: string; when: (c: TechnologyCategories) => boolean }> = [
  { role: "Full-Stack Engineer", when: (c) => c.frontend.length > 0 && c.backend.length > 0 },
  { role: "Frontend Engineer", when: (c) => c.frontend.length >= 2 },
  { role: "Backend Engineer", when: (c) => c.backend.length > 0 && c.database.length > 0 },
  { role: "AI / ML Engineer", when: (c) => c.ai.length >= 2 },
  { role: "DevOps / Platform Engineer", when: (c) => c.devops.length >= 3 },
];

export interface RuleBasedInsights extends RecruiterInsights {
  summary: string;
}

export function buildRuleBasedInsights({ github, technologyProfile, developerScore }: InsightsInput): RuleBasedInsights {
  const categories = technologyProfile.categories;
  const entries = (Object.keys(LABELS) as Array<keyof TechnologyCategories>).map((key) => ({
    key,
    label: LABELS[key],
    technologies: categories[key],
  }));
  const covered = entries.filter((entry) => entry.technologies.length > 0).sort((a, b) => b.technologies.length - a.technologies.length);
  const uncovered = entries.filter((entry) => entry.technologies.length === 0);

  const topLanguages = Object.entries(technologyProfile.languages)
    .sort(([, a], [, b]) => b - a)
    .slice(0, 3)
    .map(([language]) => language);

  const repositoryCount = github.repositories.length;
  const languagePhrase = topLanguages.length > 0 ? `, mostly in ${topLanguages.join(", ")}` : "";
  const coveragePhrase =
    covered.length > 0 ? ` Detected technologies span ${covered.map((entry) => entry.label.toLowerCase()).join(", ")}.` : "";

  const breakdown = developerScore.breakdown;
  const projectInsights = [
    `Analysis covered ${repositoryCount} original public ${repositoryCount === 1 ? "repository" : "repositories"}${languagePhrase}.`,
    `Score breakdown: repository quality ${breakdown.repositoryQuality}/30, project complexity ${breakdown.projectComplexity}/25,`,
    `skill diversity ${breakdown.skillDiversity}/20, activity ${breakdown.activity}/15, engineering practices ${breakdown.engineeringPractices}/10.`,
    "This summary was generated from DevPulse's scoring signals without an AI model.",
  ].join(" ");

  return {
    summary: `${github.user.name ?? github.user.login} has ${repositoryCount} original public ${repositoryCount === 1 ? "repository" : "repositories"}${languagePhrase}.${coveragePhrase}`,
    strengths: [
      ...(topLanguages.length > 0 ? [`Languages: ${topLanguages.join(", ")}`] : []),
      ...covered.map((entry) => `${entry.label}: ${entry.technologies.slice(0, 4).join(", ")}`),
    ].slice(0, 5),
    limitedEvidence: uncovered.slice(0, 4).map((entry) => `${entry.label}: no public evidence detected`),
    projectInsights,
    recommendedRoles: ROLE_RULES.filter((rule) => rule.when(categories)).slice(0, 3).map((rule) => rule.role),
    profileAssessment: `Rule-based overview: intelligence score ${developerScore.score}/100 across ${repositoryCount} analyzed repositories.`,
  };
}
