"use client";

import { Check, ClipboardCopy, ExternalLink, ListChecks, LoaderCircle } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import type { VivaQuestionsResponse } from "@/lib/schemas";
import { questionsText } from "@/lib/viva";
import { CodeText } from "./code-text";
import { loadQuestions } from "./load-questions";

const CODE = "rounded bg-muted px-1 font-mono text-[0.85em]";

type State = { status: "idle" } | { status: "loading" } | { status: "error"; message: string } | { status: "done"; set: VivaQuestionsResponse };

/** The viva's questions to read or copy, for someone preparing to interview this developer. */
export function QuestionList({ username, Heading }: { username: string; Heading: "h3" | "h4" }) {
  const [state, setState] = useState<State>({ status: "idle" });
  const [copied, setCopied] = useState(false);

  async function load() {
    setState({ status: "loading" });
    const result = await loadQuestions(username, "public");
    setState(result.ok ? { status: "done", set: result.set } : { status: "error", message: result.message });
  }

  async function copyAll(set: VivaQuestionsResponse) {
    const done = await navigator.clipboard?.writeText(questionsText(username, set.questions)).then(
      () => true,
      () => false,
    );
    if (!done) return toast("Couldn't copy the questions");
    setCopied(true);
    toast("Questions copied");
    window.setTimeout(() => setCopied(false), 2_000);
  }

  if (state.status !== "done") {
    return (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2" data-print-hide>
        <p className="min-w-0 flex-1 basis-64 text-sm text-muted-foreground">Interviewing this developer? Read the same questions, each with what a strong answer covers.</p>
        <Button type="button" variant="outline" size="sm" onClick={() => void load()} disabled={state.status === "loading"} data-testid="viva-list-open">
          {state.status === "loading" ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : <ListChecks aria-hidden="true" className="size-4" />}
          {state.status === "loading" ? "Reading the code…" : "Show the questions"}
        </Button>
        {state.status === "error" && (
          <p role="alert" className="basis-full text-sm text-danger">
            {state.message}
          </p>
        )}
      </div>
    );
  }

  const { set } = state;
  return (
    <section aria-labelledby="viva-list-heading" data-testid="viva-list">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Heading id="viva-list-heading" className="text-sm font-semibold">
          Questions to ask
        </Heading>
        <Button type="button" variant="outline" size="sm" onClick={() => void copyAll(set)} data-print-hide>
          {copied ? <Check aria-hidden="true" className="size-4 text-primary" /> : <ClipboardCopy aria-hidden="true" className="size-4" />}
          {copied ? "Copied" : "Copy all"}
        </Button>
      </div>
      {set.reason && <p className="mt-2 text-sm text-muted-foreground">{set.reason}</p>}
      <ol className="mt-4 space-y-5">
        {set.questions.map((question, index) => (
          <li key={`${index}-${question.question}`} className="flex gap-4">
            <span className="font-mono text-sm text-subtle-foreground">{String(index + 1).padStart(2, "0")}</span>
            <div className="min-w-0">
              <p className="break-words text-sm leading-6">
                <CodeText text={question.question} codeClassName={CODE} />
              </p>
              <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                <Badge variant={question.focus === "gap" ? "warning" : "accent"}>{question.focus === "gap" ? "Evidence gap" : question.snippet ? "Code" : "Project"}</Badge>
                {question.repo && (
                  <a
                    href={question.snippet?.url ?? `https://github.com/${username}/${question.repo}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-w-0 items-center gap-1 break-all font-mono text-muted-foreground underline decoration-border-strong underline-offset-2 hover:text-primary"
                  >
                    {question.snippet ? `${question.repo}/${question.snippet.path}` : question.repo}
                    <ExternalLink aria-hidden="true" className="size-3 shrink-0" />
                  </a>
                )}
              </p>
              {question.outline.length > 0 && (
                <p className="mt-1.5 text-xs text-muted-foreground">
                  A strong answer covers: <CodeText text={question.outline.join("; ")} codeClassName={CODE} />
                </p>
              )}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
