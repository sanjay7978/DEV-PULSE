"use client";

import { Check, ClipboardCopy, LoaderCircle, MessagesSquare } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { apiErrorSchema, type InterviewQuestionSet, interviewQuestionSetSchema } from "@/lib/schemas";
import { toast } from "@/components/ui/toast";

type State = { status: "idle" } | { status: "loading" } | { status: "error"; message: string } | { status: "done"; set: InterviewQuestionSet };

const SOURCE_LABELS: Record<InterviewQuestionSet["source"], string> = {
  gemini: "Google Gemini",
  openrouter: "OpenRouter",
  rules: "DevPulse templates (no AI)",
};

/** Generates interview questions for the report on demand; each one is tied to a repo or an evidence gap. */
export function InterviewQuestions({ username, owner, headingLevel }: { username: string; owner: string; headingLevel: "h2" | "h3" }) {
  const [state, setState] = useState<State>({ status: "idle" });
  const [copied, setCopied] = useState(false);
  const Heading = headingLevel;

  async function generate() {
    setState({ status: "loading" });
    try {
      const response = await fetch("/api/interview-questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username }),
      });
      const data: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const error = apiErrorSchema.safeParse(data);
        setState({ status: "error", message: error.success ? error.data.error.message : "Couldn't generate questions. Please try again." });
        return;
      }
      const set = interviewQuestionSetSchema.safeParse(data);
      setState(set.success ? { status: "done", set: set.data } : { status: "error", message: "The server returned an invalid response." });
    } catch {
      setState({ status: "error", message: "Network error. Please try again." });
    }
  }

  async function copyAll(set: InterviewQuestionSet) {
    const text = set.questions
      .map((question, index) => `${index + 1}. ${question.question}${question.repo ? ` [${question.repo}]` : ""}\n   Look for: ${question.rationale}`)
      .join("\n\n");
    await navigator.clipboard.writeText(`Interview questions for @${owner}\n\n${text}`).catch(() => undefined);
    setCopied(true);
    toast("Questions copied");
    setTimeout(() => setCopied(false), 2_000);
  }

  return (
    <section aria-labelledby="interview-heading">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Heading id="interview-heading" className="flex items-center gap-3 font-mono text-[11px] font-normal uppercase tracking-[0.18em] text-subtle-foreground">
          <span className="text-primary" aria-hidden="true">
            09
          </span>
          <span className="h-px w-6 bg-border-strong" aria-hidden="true" />
          Interview questions
        </Heading>
        {state.status === "done" && (
          <Button type="button" variant="outline" size="sm" onClick={() => void copyAll(state.set)} data-print-hide>
            {copied ? <Check aria-hidden="true" className="size-4 text-primary" /> : <ClipboardCopy aria-hidden="true" className="size-4" />}
            {copied ? "Copied" : "Copy all"}
          </Button>
        )}
      </div>

      {state.status !== "done" && (
        <div className="mt-4" data-print-hide>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Questions about this person&apos;s actual repositories and the areas with limited public evidence, each with what a strong answer would show.
          </p>
          <Button type="button" className="mt-4" onClick={() => void generate()} disabled={state.status === "loading"}>
            {state.status === "loading" ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : <MessagesSquare aria-hidden="true" className="size-4" />}
            {state.status === "loading" ? "Generating…" : "Generate interview questions"}
          </Button>
          {state.status === "error" && (
            <p role="alert" className="mt-3 text-sm text-danger">
              {state.message}
            </p>
          )}
        </div>
      )}

      {state.status === "done" && (
        <>
          <ol className="mt-4 space-y-5">
            {state.set.questions.map((question, index) => (
              <li key={`${index}-${question.question}`} className="flex gap-4">
                <span className="font-mono text-sm text-subtle-foreground">{String(index + 1).padStart(2, "0")}</span>
                <div>
                  <p className="text-sm leading-6">{question.question}</p>
                  <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                    <Badge variant={question.focus === "strength" ? "accent" : "warning"}>{question.focus === "strength" ? "Strength" : "Evidence gap"}</Badge>
                    {question.repo && (
                      <a
                        href={`https://github.com/${owner}/${question.repo}`}
                        target="_blank"
                        rel="noreferrer"
                        className="font-mono text-muted-foreground underline decoration-border-strong underline-offset-2 hover:text-primary"
                      >
                        {question.repo}
                      </a>
                    )}
                  </p>
                  {question.rationale && <p className="mt-1.5 text-xs text-muted-foreground">Look for: {question.rationale}</p>}
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-5 text-xs text-subtle-foreground">Written by {SOURCE_LABELS[state.set.source]}. Repository references are checked against the analysis.</p>
        </>
      )}
    </section>
  );
}
