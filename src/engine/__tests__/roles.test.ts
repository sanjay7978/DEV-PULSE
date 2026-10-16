import { describe, expect, it } from "vitest";
import { analyzeProfile } from "../index";
import { ROLE_IDS, ROLE_PRESETS, scoreForRole } from "../roles";
import { NOW, packageJson, profile, repo, strongRepo, weeklyContributions } from "./fixtures";

describe("ROLE_PRESETS", () => {
  it.each(ROLE_IDS)("%s weights sum to 100", (role) => {
    expect(Object.values(ROLE_PRESETS[role].weights).reduce((sum, value) => sum + value, 0)).toBe(100);
  });
});

describe("scoreForRole", () => {
  const fullStack = analyzeProfile(profile([strongRepo("inventory-service"), strongRepo("billing-api")], { contributions: weeklyContributions(40) }), NOW);

  it("reproduces the engine score for the general role", () => {
    expect(scoreForRole(fullStack, "general").score).toBe(fullStack.score);
  });

  it("stays within 0–100 with components summing to the total", () => {
    for (const role of ROLE_IDS) {
      const result = scoreForRole(fullStack, role);
      expect(result.score).toBeGreaterThanOrEqual(0);
      expect(result.score).toBeLessThanOrEqual(100);
      expect(Math.round(result.components.reduce((sum, item) => sum + item.score, 0))).toBe(result.score);
      expect(result.components.reduce((sum, item) => sum + item.max, 0)).toBe(100);
    }
  });

  it("rewards an ML profile under the ML role more than a frontend profile", () => {
    const ml = analyzeProfile(
      profile([
        repo({ name: "trainer", languages: { Python: 80_000 }, files: { requirementsTxt: "torch\ntransformers\nscikit-learn\npandas\nopenai\n" } }),
        repo({ name: "rag-bot", languages: { Python: 60_000 }, files: { requirementsTxt: "langchain\nopenai\nanthropic\n" } }),
      ]),
      NOW,
    );
    const frontend = analyzeProfile(
      profile([repo({ name: "ui-kit", files: { packageJson: packageJson(["react", "next", "tailwindcss"], ["vitest", "@playwright/test"]) } })]),
      NOW,
    );
    expect(scoreForRole(ml, "ml").score - ml.score).toBeGreaterThan(scoreForRole(frontend, "ml").score - frontend.score);
    expect(scoreForRole(frontend, "frontend").components.find((item) => item.id === "stackFit")?.score).toBeGreaterThan(
      scoreForRole(ml, "frontend").components.find((item) => item.id === "stackFit")?.score ?? Infinity,
    );
  });

  it("is deterministic", () => {
    expect(scoreForRole(fullStack, "backend")).toEqual(scoreForRole(structuredClone(fullStack), "backend"));
  });
});
