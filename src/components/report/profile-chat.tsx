"use client";

import { AlertTriangle, ArrowUp, LoaderCircle, RotateCcw } from "lucide-react";
import { type FormEvent, Fragment, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { askProfile, type ChatStage } from "@/lib/chat-client";
import { CHAT_QUESTION_MAX, type ChatMessage, type ChatResult, type ChatSource } from "@/lib/schemas";
import { cn } from "@/lib/utils";

type Turn =
  | { role: "user"; content: string }
  | { role: "assistant"; status: "streaming"; content: string; stage: ChatStage | null }
  | { role: "assistant"; status: "done"; result: ChatResult }
  | { role: "assistant"; status: "error"; message: string };

const SUGGESTIONS = ["What has this person built with AI?", "Is there evidence of production deployments?", "How do they test their code?"];

const STAGE_TEXT: Record<ChatStage, string> = {
  indexing: "Reading the profile (first question takes a few seconds)…",
  retrieving: "Finding relevant evidence…",
  answering: "Writing an answer…",
};

const PROVIDER: Record<ChatResult["source"], string> = { gemini: "Google Gemini", openrouter: "OpenRouter", rules: "no AI" };

function SourceCard({ source, owner, turn }: { source: ChatSource; owner: string; turn: number }) {
  return (
    <li id={`chat-${turn}-source-${source.id}`} className="scroll-mt-24 rounded-lg border border-border bg-background p-3 target:border-primary" data-kind={source.kind}>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="font-mono text-subtle-foreground">S{source.id}</span>
        <Badge variant={source.kind === "fact" ? "accent" : "warning"}>{source.kind === "fact" ? "Code evidence" : "README · self-reported"}</Badge>
        {source.repo && (
          <a href={`https://github.com/${owner}/${source.repo}`} target="_blank" rel="noreferrer" className="font-mono text-muted-foreground underline decoration-border-strong underline-offset-2 hover:text-primary">
            {source.repo}
          </a>
        )}
        {source.heading && <span className="text-muted-foreground">· {source.heading}</span>}
      </div>
      <p className="mt-1.5 whitespace-pre-line text-xs leading-5 text-muted-foreground">{source.snippet}</p>
    </li>
  );
}

/**
 * Renders answer text with [S#] markers as links to the numbered sources. A
 * citation of README text says so where the claim is made, whatever the
 * wording around it: the label comes from the source, not from the AI.
 */
function AnswerText({ text, turn, sources = [] }: { text: string; turn: number; sources?: ChatSource[] }) {
  const readme = new Set(sources.filter((source) => source.kind === "readme").map((source) => source.id));
  return (
    <p className="whitespace-pre-line text-sm leading-6">
      {text.split(/(\[S\d+\])/).map((part, index) => {
        const match = /^\[S(\d+)\]$/.exec(part);
        if (!match) return <Fragment key={index}>{part}</Fragment>;
        const selfReported = readme.has(Number(match[1]));
        return (
          <a
            key={index}
            href={`#chat-${turn}-source-${match[1]}`}
            className={cn(
              "mx-0.5 inline-flex rounded px-1 align-text-top font-mono text-[10px] leading-4 no-underline hover:underline",
              selfReported ? "bg-warning-soft text-warning" : "bg-primary-soft text-primary",
            )}
            title={selfReported ? "Self-reported: from a README, not checked in code" : undefined}
            aria-label={selfReported ? `README S${match[1]}, self-reported source` : `S${match[1]}, source`}
            data-kind={selfReported ? "readme" : undefined}
          >
            {selfReported ? `README S${match[1]}` : `S${match[1]}`}
          </a>
        );
      })}
    </p>
  );
}

/** Retrieval-augmented Q&A about this profile, with cited sources. */
export function ProfileChat({ username, owner, headingLevel }: { username: string; owner: string; headingLevel: "h2" | "h3" }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const Heading = headingLevel;
  const busy = turns.at(-1)?.role === "assistant" && (turns.at(-1) as Extract<Turn, { role: "assistant" }>).status === "streaming";

  const updateLast = (update: (turn: Turn) => Turn) => setTurns((current) => [...current.slice(0, -1), update(current[current.length - 1])]);

  async function ask(question: string) {
    const trimmed = question.trim();
    if (trimmed.length < 3 || busy) return;
    // Conversation context: completed turns only, answers as the validated text.
    const history: ChatMessage[] = turns.flatMap((turn): ChatMessage[] =>
      turn.role === "user" ? [{ role: "user", content: turn.content.slice(0, 1_000) }] : turn.status === "done" ? [{ role: "assistant", content: turn.result.answer.slice(0, 1_000) }] : [],
    );
    setInput("");
    setTurns((current) => [...current, { role: "user", content: trimmed }, { role: "assistant", status: "streaming", content: "", stage: null }]);

    try {
      const result = await askProfile(
        { username, question: trimmed, history: history.slice(-6) },
        {
          onStage: (stage) => updateLast((turn) => (turn.role === "assistant" && turn.status === "streaming" ? { ...turn, stage } : turn)),
          onDelta: (text) => updateLast((turn) => (turn.role === "assistant" && turn.status === "streaming" ? { ...turn, content: turn.content + text } : turn)),
          onReset: () => updateLast((turn) => (turn.role === "assistant" && turn.status === "streaming" ? { ...turn, content: "" } : turn)),
        },
      );
      updateLast(() => ({ role: "assistant", status: "done", result }));
    } catch (error) {
      updateLast(() => ({ role: "assistant", status: "error", message: error instanceof Error ? error.message : "Something went wrong." }));
    }
    inputRef.current?.focus();
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void ask(input);
  }

  return (
    <section aria-labelledby="profile-chat-heading" data-print-hide>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Heading id="profile-chat-heading" className="text-base font-semibold tracking-tight">
          Ask about this profile
        </Heading>
        {turns.length > 0 && (
          <Button type="button" variant="ghost" size="sm" onClick={() => setTurns([])} disabled={busy}>
            <RotateCcw aria-hidden="true" className="size-4" />
            Clear chat
          </Button>
        )}
      </div>
      <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
        Answers come only from this profile&apos;s analysis and READMEs, and every claim links to its source. A <strong className="font-medium text-foreground">README</strong> label means it&apos;s the
        developer&apos;s own description, not checked in code.
      </p>

      {turns.length === 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {SUGGESTIONS.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => void ask(suggestion)}
              className="rounded-full border border-border-strong px-3 py-1.5 text-xs text-muted-foreground hover:border-primary hover:text-primary"
            >
              {suggestion}
            </button>
          ))}
        </div>
      )}

      <ol className="mt-5 space-y-5" aria-live="polite">
        {turns.map((turn, index) => (
          <li key={index} className={cn(turn.role === "user" ? "flex justify-end" : "")}>
            {turn.role === "user" ? (
              <p className="max-w-[85%] rounded-2xl rounded-br-sm bg-foreground px-4 py-2 text-sm text-background">{turn.content}</p>
            ) : turn.status === "streaming" ? (
              <div className="max-w-3xl">
                {turn.content ? (
                  <AnswerText text={turn.content} turn={index} />
                ) : (
                  <p className="flex items-center gap-2 text-sm text-muted-foreground">
                    <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
                    {turn.stage ? STAGE_TEXT[turn.stage] : "Starting…"}
                  </p>
                )}
              </div>
            ) : turn.status === "error" ? (
              <p role="alert" className="text-sm text-danger">
                {turn.message}
              </p>
            ) : (
              <div className="max-w-3xl" data-testid="chat-answer">
                <AnswerText text={turn.result.answer} turn={index} sources={turn.result.sources} />
                {turn.result.unsupported && (
                  <p className="mt-2 flex items-start gap-2 rounded-md bg-warning-soft px-3 py-2 text-xs text-warning">
                    <AlertTriangle aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
                    This answer doesn&apos;t cite any source. Treat it as unverified.
                  </p>
                )}
                {turn.result.sources.length > 0 && (
                  <details className="mt-3" open={turn.result.source === "rules" || turn.result.citations.length > 0}>
                    <summary className="cursor-pointer text-xs text-subtle-foreground">
                      Sources ({turn.result.sources.length}) · answered by {PROVIDER[turn.result.source]}
                    </summary>
                    <ul className="mt-2 grid gap-2 md:grid-cols-2">
                      {turn.result.sources
                        .filter((source) => turn.result.source === "rules" || turn.result.citations.includes(source.id))
                        .map((source) => (
                          <SourceCard key={source.id} source={source} owner={owner} turn={index} />
                        ))}
                    </ul>
                  </details>
                )}
              </div>
            )}
          </li>
        ))}
      </ol>

      <form onSubmit={onSubmit} className="mt-5 flex items-end gap-2">
        <label htmlFor="profile-chat-input" className="sr-only">
          Ask a question about this profile
        </label>
        <textarea
          id="profile-chat-input"
          ref={inputRef}
          rows={1}
          value={input}
          maxLength={CHAT_QUESTION_MAX}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              void ask(input);
            }
          }}
          placeholder="Ask about their projects, stack, or practices…"
          className="min-h-11 flex-1 resize-none rounded-md border border-input bg-card px-4 py-2.5 text-sm outline-none placeholder:text-subtle-foreground focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-ring"
        />
        <Button type="submit" disabled={busy || input.trim().length < 3} aria-label="Ask">
          {busy ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : <ArrowUp aria-hidden="true" className="size-4" />}
        </Button>
      </form>
    </section>
  );
}
