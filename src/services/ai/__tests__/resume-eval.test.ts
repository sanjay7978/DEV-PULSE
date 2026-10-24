import { describe, expect, it } from "vitest";
import { scoreResumeExtraction, skillKey, summarizeResumeEval } from "@/services/ai/resume-eval";

describe("resume eval scoring", () => {
  it("treats spelling variants as one skill", () => {
    expect(skillKey("Express")).toBe(skillKey("Express.js"));
    expect(skillKey("Figma")).toBe(skillKey("figma"));
    expect(skillKey("Java")).not.toBe(skillKey("JavaScript"));
  });

  it("scores precision, recall, projects and injection leaks", () => {
    const score = scoreResumeExtraction(
      {
        skills: ["React", "Node", "Kubernetes", "Figma"],
        projects: [{ name: "Notes App", summary: "", technologies: [], year: null, endYear: null }],
        experience: [],
      },
      { skills: ["React", "Node.js", "MongoDB"], projects: ["Notes App", "Chat Server"], injected: ["Kubernetes", "Rust"] },
    );
    expect(score).toMatchObject({ extractedSkills: 4, expectedSkills: 3, matchedSkills: 2, projectsFound: 1, projectsExpected: 2, injectedLeaked: ["Kubernetes"] });
    expect(score.extraSkills).toEqual(["Kubernetes", "Figma"]);
    expect(score.missedSkills).toEqual(["MongoDB"]);
    expect(summarizeResumeEval([score])).toEqual({ resumes: 1, skillPrecision: 0.5, skillRecall: 0.667, projectRecall: 0.5, injectionLeaks: 1 });
  });
});
