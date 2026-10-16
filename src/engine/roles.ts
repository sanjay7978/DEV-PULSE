import type { ScoreCategoryId, TechCategory } from "./types";

/**
 * Role-specific scoring. Re-weights an existing analysis for a target role
 * without refetching anything: each category keeps its achieved fraction
 * (score / max), and the role decides how much each category is worth.
 * Roles also add "stack fit": coverage of the technology areas the role
 * cares about. Pure and deterministic, so it runs in the browser too.
 */

export const ROLE_IDS = ["general", "frontend", "backend", "ml"] as const;
export type RoleId = (typeof ROLE_IDS)[number];

export interface RolePreset {
  id: RoleId;
  label: string;
  description: string;
  /** Points per component; always sums to 100. */
  weights: Record<ScoreCategoryId | "stackFit", number>;
  /** Technology areas that make up "stack fit" for this role. */
  focus: TechCategory[];
}

export const ROLE_PRESETS: Record<RoleId, RolePreset> = {
  general: {
    id: "general",
    label: "General",
    description: "Balanced weighting across all categories (the default score).",
    weights: { repositoryQuality: 30, projectComplexity: 25, skillDiversity: 20, activity: 15, engineeringPractices: 10, stackFit: 0 },
    focus: [],
  },
  frontend: {
    id: "frontend",
    label: "Frontend",
    description: "Emphasizes frontend and testing stack, documentation, and engineering practices.",
    weights: { repositoryQuality: 25, projectComplexity: 15, skillDiversity: 10, activity: 15, engineeringPractices: 15, stackFit: 20 },
    focus: ["frontend", "testing"],
  },
  backend: {
    id: "backend",
    label: "Backend",
    description: "Emphasizes multi-layer applications and backend, database, and DevOps stack.",
    weights: { repositoryQuality: 20, projectComplexity: 25, skillDiversity: 10, activity: 15, engineeringPractices: 10, stackFit: 20 },
    focus: ["backend", "database", "devops"],
  },
  ml: {
    id: "ml",
    label: "ML / AI",
    description: "Emphasizes AI/ML stack (model libraries, LLM SDKs, data tooling).",
    weights: { repositoryQuality: 20, projectComplexity: 15, skillDiversity: 10, activity: 15, engineeringPractices: 10, stackFit: 30 },
    focus: ["ai"],
  },
};

export interface RoleScoreInput {
  categories: Array<{ id: ScoreCategoryId; label: string; score: number; max: number }>;
  /** Coverage per technology area, 0–100 (EngineResult.skillCoverage). */
  skillCoverage: Array<{ category: string; value: number }>;
}

export interface RoleScoreComponent {
  id: ScoreCategoryId | "stackFit";
  label: string;
  score: number;
  max: number;
}

export interface RoleScore {
  role: RoleId;
  score: number;
  components: RoleScoreComponent[];
}

export function isRoleId(value: unknown): value is RoleId {
  return typeof value === "string" && (ROLE_IDS as readonly string[]).includes(value);
}

export function scoreForRole(input: RoleScoreInput, role: RoleId): RoleScore {
  const preset = ROLE_PRESETS[role];
  const round1 = (value: number) => Math.round(value * 10) / 10;

  const components: RoleScoreComponent[] = input.categories
    .filter((category) => preset.weights[category.id] > 0)
    .map((category) => {
      const max = preset.weights[category.id];
      const fraction = category.max > 0 ? category.score / category.max : 0;
      return { id: category.id, label: category.label, max, score: round1(fraction * max) };
    });

  if (preset.weights.stackFit > 0) {
    const coverage = preset.focus.map(
      (area) => input.skillCoverage.find((item) => item.category === area)?.value ?? 0,
    );
    const fraction = coverage.reduce((sum, value) => sum + value, 0) / (coverage.length * 100);
    const max = preset.weights.stackFit;
    components.push({ id: "stackFit", label: `${preset.label} stack fit`, max, score: round1(fraction * max) });
  }

  const total = Math.round(components.reduce((sum, component) => sum + component.score, 0));
  return { role, score: Math.max(0, Math.min(100, total)), components };
}
