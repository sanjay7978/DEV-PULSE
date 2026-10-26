import { describe, expect, it } from "vitest";
import type { ResumeLine } from "@/lib/schemas";
import { scoreResumeLines, summarizeResumeLinesEval } from "@/services/ai/resume-lines-eval";

const line = (repo: string, text: string, source: ResumeLine["source"], kinds: Array<ResumeLine["facts"][number]["kind"]> = ["technology"]): ResumeLine => ({
  kind: "resume",
  project: repo,
  repo,
  url: `https://github.com/dev/${repo}`,
  original: null,
  line: text,
  source,
  facts: kinds.map((kind, index) => ({ id: `f${index + 1}`, kind, text: kind })),
});

describe("resume lines eval scoring", () => {
  const lines = [
    line("tested", "Built a log analyzer in Python with pytest tests", "ai", ["language", "tests"]),
    line("ci-only", "Built a rental system in Python", "ai"),
    line("plain", "Built a notes app in React for users", "ai"),
    line("other", "Built Other using React.", "template"),
  ];
  const score = scoreResumeLines(lines, { "invented-number": 1 }, (repo) => repo === "tested" || repo === "ci-only", ["users", "Kubernetes"]);

  it("counts accepted AI lines, practice coverage, and leaks", () => {
    expect(score).toMatchObject({ lines: 4, aiLines: 3, practiceLines: 2, practiceCovered: 1, leaks: ["plain: users"], words: [9, 6, 8] });
  });

  it("summarizes the pass rate over everything the model wrote", () => {
    const summary = summarizeResumeLinesEval([score, scoreResumeLines([], { missing: 2 }, () => false)]);
    // 3 accepted, 3 rejected (1 invented number, 2 missing).
    expect(summary).toEqual({ cases: 2, lines: 4, passRate: 0.5, rejected: { "invented-number": 1, missing: 2 }, practiceCoverage: 0.5, leaks: 1, medianWords: 8 });
  });
});
