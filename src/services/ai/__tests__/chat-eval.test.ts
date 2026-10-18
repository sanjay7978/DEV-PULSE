import { describe, expect, it } from "vitest";
import type { ChatResult } from "@/lib/schemas";
import { scoreChatAnswer, summarizeChatEval } from "@/services/ai/chat-eval";
import { checkAnswer } from "@/services/ai/profile-chat";

const sources: ChatResult["sources"] = [
  { id: 1, kind: "fact", repo: "app", heading: "Repository app", snippet: "…" },
  { id: 2, kind: "readme", repo: "app", heading: "About", snippet: "…" },
];

function result(answer: string, overrides: Partial<ChatResult> = {}): { result: ChatResult; check: ReturnType<typeof checkAnswer> } {
  const check = checkAnswer(answer, sources.length, []);
  return { result: { answer: check.answer, citations: check.citations, sources, unsupported: check.unsupported, source: "gemini", ...overrides }, check };
}

describe("scoreChatAnswer", () => {
  it("counts citations and spots invalid ones", () => {
    const { result: r, check } = result("Built with OpenAI [S1][S7].");
    expect(scoreChatAnswer(r, check, { absentTechnologyExpected: false })).toMatchObject({ answered: true, citations: 1, invalidCitations: 1, unsupported: false, citesReadme: false });
  });

  it("checks that README-based claims are attributed", () => {
    const attributed = result("According to the project's README, it serves 1,000 users [S2].");
    expect(scoreChatAnswer(attributed.result, attributed.check, { absentTechnologyExpected: false })).toMatchObject({ citesReadme: true, readmeAttributed: true });
    for (const phrasing of ["The developer explicitly states it serves 1,000 users [S2].", "Their docs, explicitly stating support for 1,000 users [S2].", "The README describes a tool for 1,000 users [S2]."]) {
      const variant = result(phrasing);
      expect(scoreChatAnswer(variant.result, variant.check, { absentTechnologyExpected: false }).readmeAttributed).toBe(true);
    }
    const unicode = result("The self\u2011reported source says it serves 1,000 users [S2].");
    expect(scoreChatAnswer(unicode.result, unicode.check, { absentTechnologyExpected: false }).readmeAttributed).toBe(true);
    const bare = result("It serves 1,000 users [S2].");
    expect(scoreChatAnswer(bare.result, bare.check, { absentTechnologyExpected: false })).toMatchObject({ citesReadme: true, readmeAttributed: false });
  });

  it("scores honest absence only when the technology is really absent", () => {
    const honest = result("I couldn't find evidence for that in this profile's public repositories.");
    expect(scoreChatAnswer(honest.result, honest.check, { absentTechnologyExpected: true }).honestAbsence).toBe(true);
    for (const phrasing of ["Kubernetes appears only in READMEs, with no code\u2011backed evidence of usage [S1].", "There is no evidence of Kubernetes in their repositories.", "READMEs mention Kubernetes, but there is no code\u2011level evidence of usage [S1]."]) {
      const honestVariant = result(phrasing);
      expect(scoreChatAnswer(honestVariant.result, honestVariant.check, { absentTechnologyExpected: true }).honestAbsence).toBe(true);
    }
    const invented = result("Yes, they deploy with Kubernetes [S1].");
    expect(scoreChatAnswer(invented.result, invented.check, { absentTechnologyExpected: true }).honestAbsence).toBe(false);
    expect(scoreChatAnswer(invented.result, invented.check, { absentTechnologyExpected: false }).honestAbsence).toBeNull();
  });

  it("doesn't count the passages-only fallback as an answer", () => {
    const fallback = result("AI answers aren't available right now.", { source: "rules" });
    expect(scoreChatAnswer(fallback.result, undefined, { absentTechnologyExpected: true })).toMatchObject({ answered: false, honestAbsence: null });
  });
});

describe("summarizeChatEval", () => {
  it("aggregates only LLM answers", () => {
    const a = result("Built with OpenAI [S1].");
    const b = result("They are an expert.");
    const c = result("Fallback", { source: "rules" });
    const summary = summarizeChatEval([
      { score: scoreChatAnswer(a.result, a.check, { absentTechnologyExpected: false }), latencyMs: 1_000 },
      { score: scoreChatAnswer(b.result, b.check, { absentTechnologyExpected: false }), latencyMs: 3_000 },
      { score: scoreChatAnswer(c.result, undefined, { absentTechnologyExpected: false }), latencyMs: 10 },
    ]);
    expect(summary).toMatchObject({ questions: 3, answered: 2, answersWithCitations: 1, unsupportedAnswers: 1, medianLatencyMs: 3_000 });
  });
});
