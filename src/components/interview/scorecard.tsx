"use client";

import { Check, ClipboardCopy, ExternalLink, RotateCcw } from "lucide-react";
import { useState } from "react";
import { toast } from "@/components/ui/toast";
import {
  type AnswerMetrics,
  answerContextFor,
  answerMetrics,
  answerScores,
  highlightSegments,
  interviewScore,
  type ScoredAnswer,
} from "@/lib/mock-interview";
import type { InsightsSource, VivaQuestion } from "@/lib/schemas";
import { codeGrounding, vivaAnswerContext, vivaAnswerScores, vivaAuthorshipLabel, vivaInterviewScore } from "@/lib/viva";
import { cn } from "@/lib/utils";
import { CodeText } from "./code-text";
import type { AnswerRecord, MockReport, SessionFeedback, SessionKind } from "./mock-interview";

const SOURCE_LABELS: Record<InsightsSource, string> = {
  gemini: "Feedback by Google Gemini, checked by DevPulse",
  openrouter: "Feedback by OpenRouter, checked by DevPulse",
  rules: "Feedback from DevPulse's rules (no AI)",
};

const BARS: Array<{ key: "clarity" | "depth" | "evidence"; label: string; hint: string; color: string }> = [
  { key: "clarity", label: "Clarity", hint: "A full answer, a natural pace, few filler words", color: "var(--star-2)" },
  { key: "depth", label: "Depth", hint: "The why and the trade-offs, and handling the follow-up", color: "var(--star-5)" },
  { key: "evidence", label: "Evidence", hint: "The real stack, how you tested it, what you built", color: "var(--star-1)" },
];

function verdict(score: number): string {
  if (score >= 80) return "Interview-ready";
  if (score >= 60) return "Solid, with a few gaps";
  if (score >= 40) return "Getting there";
  return "Worth another practice";
}

function Transcript({ text, technologies }: { text: string; technologies: string[] }) {
  return (
    <p className="text-[14px] leading-relaxed text-night-foreground/90">
      {highlightSegments(text, technologies).map((segment, index) =>
        segment.kind === "plain" ? (
          <span key={index}>{segment.text}</span>
        ) : segment.kind === "filler" ? (
          <span key={index} className="text-night-muted underline decoration-[color:var(--star-4)] decoration-wavy underline-offset-4" title="Filler word">
            {segment.text}
          </span>
        ) : (
          <mark key={index} className="rounded bg-[color:var(--star-1)]/20 px-0.5 text-[color:var(--star-1)]" title="Technology from this repo">
            {segment.text}
          </mark>
        ),
      )}
    </p>
  );
}

function Delivery({ metrics }: { metrics: AnswerMetrics }) {
  const items = [
    metrics.seconds !== null ? `${Math.floor(metrics.seconds / 60)}:${String(metrics.seconds % 60).padStart(2, "0")}` : "typed",
    `${metrics.words} words`,
    metrics.wordsPerMinute !== null ? `${metrics.wordsPerMinute} wpm` : null,
    `${metrics.fillerCount} filler${metrics.fillerCount === 1 ? "" : "s"}`,
  ].filter(Boolean);
  return <p className="font-mono text-[11px] text-night-muted">{items.join(" · ")}</p>;
}

/** The end of the mock interview: an overall score, three explained bars, and feedback on every answer. */
export function Scorecard({
  kind = "mock",
  username,
  report,
  records,
  feedback,
  vivaQuestions = [],
  onRestart,
}: {
  kind?: SessionKind;
  username: string;
  report: MockReport;
  records: AnswerRecord[];
  feedback: SessionFeedback;
  /** The viva's questions with their snippets, by index. */
  vivaQuestions?: VivaQuestion[];
  onRestart: () => void;
}) {
  const viva = kind === "viva";
  const noun = viva ? "viva" : "mock interview";
  const [copied, setCopied] = useState(false);
  const byIndex = new Map(feedback.answers.map((item) => [item.index, item]));
  const rows = [...records]
    .sort((a, b) => a.index - b.index)
    .map((record) => {
      const vivaQuestion = vivaQuestions[record.index];
      const context = vivaQuestion ? vivaAnswerContext(vivaQuestion) : answerContextFor(report, record.question);
      const metrics = record.transcript ? answerMetrics(record.transcript, record.seconds, context) : null;
      const followUp = record.followUpTranscript ? answerMetrics(record.followUpTranscript, record.followUpSeconds, context) : null;
      const item = byIndex.get(record.index);
      const scored: ScoredAnswer = { metrics, followUp, followUpAsked: record.followUp !== null, ai: item?.scores ?? null };
      const snippet = vivaQuestion?.snippet;
      const text = [record.transcript, record.followUpTranscript].filter(Boolean).join(" ");
      const share = item?.grounding?.share ?? (snippet ? codeGrounding(text, snippet).share : 0);
      return { record, context, metrics, item, snippet, share, scores: viva ? vivaAnswerScores(scored, share) : answerScores(scored), scored };
    });
  const total = viva ? vivaInterviewScore(rows.map((row) => ({ answer: row.scored, share: row.share }))) : interviewScore(rows.map((row) => row.scored));

  async function copy() {
    const text = [
      `DevPulse ${noun} · @${username} · ${total.overall}/100 (${verdict(total.overall)})`,
      `Clarity ${total.clarity} · Depth ${total.depth} · Evidence ${total.evidence}`,
      "",
      ...rows.flatMap(({ record, item }, index) => [
        `${index + 1}. ${record.question.question}`,
        `Your answer: ${record.transcript || "(skipped)"}`,
        ...(record.followUp ? [`Follow-up: ${record.followUp}`, `Your answer: ${record.followUpTranscript ?? "(skipped)"}`] : []),
        ...(viva ? [`Code correctness: ${item?.correctness == null ? "unavailable" : `${item.correctness}/5`}`] : []),
        ...(item?.strengths ?? []).map((line) => `+ ${line}`),
        ...(item?.improve ?? []).map((line) => `→ ${line}`),
        "",
      ]),
    ].join("\n");
    await navigator.clipboard?.writeText(text).catch(() => undefined);
    setCopied(true);
    toast("Scorecard copied");
    window.setTimeout(() => setCopied(false), 2_000);
  }

  const pill =
    "inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--star-1)]";

  return (
    <div className="mx-auto max-w-3xl px-5 pb-16 pt-2 sm:px-8" data-testid={`${kind}-scorecard`}>
      <section className="flex flex-col items-center gap-6 text-center sm:flex-row sm:text-left">
        <div className="relative grid size-36 shrink-0 place-items-center">
          <svg viewBox="0 0 100 100" className="absolute inset-0 size-full -rotate-90" aria-hidden="true">
            <circle cx="50" cy="50" r="44" fill="none" stroke="var(--night-border)" strokeWidth="6" />
            <circle cx="50" cy="50" r="44" fill="none" stroke="var(--star-1)" strokeWidth="6" strokeLinecap="round" strokeDasharray={`${(total.overall / 100) * 276.5} 276.5`} className="gauge-draw" />
          </svg>
          <p className="font-display text-5xl leading-none tabular-nums" data-testid={`${kind}-score`}>
            {total.overall}
          </p>
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-night-muted">{viva ? "Viva practice score" : "Your mock interview"}</p>
          <h2 className="mt-2 font-display text-4xl leading-tight">{verdict(total.overall)}</h2>
          <div className="mt-4 grid gap-2.5">
            {BARS.map((bar) => (
              <div key={bar.key} title={bar.hint}>
                <div className="flex justify-between text-xs">
                  <span className="text-night-foreground">{bar.label}</span>
                  <span className="font-mono tabular-nums text-night-muted">{total[bar.key]}</span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-night-border">
                  <div className="bar-grow h-full rounded-full" style={{ width: `${total[bar.key]}%`, background: bar.color }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <p className="mt-6 text-center font-mono text-[11px] text-night-muted sm:text-left" data-testid={`${kind}-source`}>
        {SOURCE_LABELS[feedback.source]}. Scores come from what you said: length, pace, fillers, reasons, the stack and how you checked your work
        {feedback.source === "rules" ? "." : "; the AI can move each by at most 40%."}
      </p>
      {viva && <p className="mt-2 text-center text-xs text-night-muted sm:text-left">Skipped answers count as zero in the practice score. Code correctness is shown separately for each answer.</p>}
      {feedback.note && <p className="mt-2 text-center text-xs text-[color:var(--star-4)] sm:text-left">{feedback.note}</p>}

      <ol className="mt-10 space-y-6">
        {rows.map(({ record, context, metrics, item, snippet, scores }, index) => (
          <li key={record.index} className="rounded-2xl border border-night-border bg-night/70 p-5 sm:p-6" data-testid={`${kind}-answer`}>
            <div className="flex items-start gap-3">
              <span className="font-mono text-xs text-night-muted">{String(index + 1).padStart(2, "0")}</span>
              <div className="min-w-0 flex-1">
                <p className="font-medium leading-snug">
                  <CodeText text={record.question.question} />
                </p>
                {record.question.repo && <p className="mt-1 font-mono text-[11px] text-night-muted">{record.question.repo}</p>}
                {snippet && (
                  <a href={snippet.url} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 font-mono text-[11px] text-[color:var(--star-2)] hover:underline" data-testid="viva-code-link">
                    Code: {snippet.path} <ExternalLink aria-hidden="true" className="size-3" />
                    <span className="sr-only">(opens these lines on GitHub)</span>
                  </a>
                )}
                {snippet && <p className="mt-1 text-xs text-night-muted">{vivaAuthorshipLabel(snippet.authorship)}</p>}
              </div>
              <span className="font-mono text-xs tabular-nums text-night-muted" title="Clarity, depth and evidence for this answer">
                C {scores.clarity} · D {scores.depth} · E {scores.evidence}
              </span>
            </div>

            <div className="mt-4 space-y-3 border-l border-night-border pl-4">
              {record.transcript ? <Transcript text={record.transcript} technologies={[...context.technologies, ...context.repoTechnologies]} /> : <p className="text-sm italic text-night-muted">Skipped.</p>}
              {metrics && <Delivery metrics={metrics} />}
              {record.followUp && (
                <div className="pt-2">
                  <p className="text-sm text-[color:var(--star-2)]">Follow-up: {record.followUp}</p>
                  {record.followUpTranscript ? (
                    <div className="mt-1.5">
                      <Transcript text={record.followUpTranscript} technologies={[...context.technologies, ...context.repoTechnologies]} />
                    </div>
                  ) : (
                    <p className="mt-1 text-sm italic text-night-muted">Skipped.</p>
                  )}
                </div>
              )}
            </div>

            {metrics && (context.repoTechnologies.length > 0) && (
              <p className="mt-4 text-xs text-night-muted">
                {metrics.technologies.length > 0 ? <>You named <span className="text-night-foreground">{metrics.technologies.join(", ")}</span>. </> : null}
                {metrics.missed.length > 0 && (
                  <>
                    This repo also uses <span className="text-night-foreground">{metrics.missed.join(", ")}</span>.
                  </>
                )}
              </p>
            )}

            {item && (
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                {viva && (
                  <p className="text-sm sm:col-span-2" data-testid="viva-correctness">
                    <span className="mr-2 font-mono text-[10px] uppercase tracking-[0.18em] text-night-muted">Code correctness</span>
                    {item.correctness == null ? "Unavailable with rules feedback" : `${item.correctness}/5`}
                  </p>
                )}
                {viva && item.accuracy && (
                  <p className="text-sm sm:col-span-2" data-testid="viva-accuracy">
                    <span className="mr-2 font-mono text-[10px] uppercase tracking-[0.18em] text-night-muted">Against the code</span>
                    <CodeText text={item.accuracy} />
                  </p>
                )}
                {item.strengths.length > 0 && (
                  <div>
                    <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[color:var(--star-1)]">What worked</p>
                    <ul className="mt-2 space-y-1.5 text-sm">
                      {item.strengths.map((line) => (
                        <li key={line}>
                          <CodeText text={line} />
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {item.improve.length > 0 && (
                  <div>
                    <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[color:var(--star-3)]">Make it stronger</p>
                    <ul className="mt-2 space-y-1.5 text-sm">
                      {item.improve.map((line) => (
                        <li key={line}>
                          <CodeText text={line} />
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {item.quote && <blockquote className="border-l-2 border-[color:var(--star-2)] pl-3 text-sm italic text-night-muted sm:col-span-2">“{item.quote}”</blockquote>}
                {item.outline.length > 0 && (
                  <div className="sm:col-span-2">
                    <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-night-muted">A strong answer covers</p>
                    <ol className="mt-2 flex flex-wrap gap-1.5">
                      {item.outline.map((line, step) => (
                        <li key={line} className={cn("rounded-full border border-night-border px-2.5 py-1 text-xs")}>
                          <span className="mr-1 font-mono text-night-muted">{step + 1}</span>
                          <CodeText text={line} />
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
              </div>
            )}
          </li>
        ))}
      </ol>

      <div className="mt-10 flex flex-wrap justify-center gap-3">
        <button type="button" onClick={onRestart} className={cn(pill, "border-night-foreground bg-night-foreground text-night")} data-testid={`${kind}-restart`}>
          <RotateCcw aria-hidden="true" className="size-4" /> {viva ? "Go again" : "Practice again"}
        </button>
        <button type="button" onClick={copy} className={cn(pill, "border-night-border text-night-foreground hover:border-night-foreground")}>
          {copied ? <Check aria-hidden="true" className="size-4" /> : <ClipboardCopy aria-hidden="true" className="size-4" />}
          Copy scorecard
        </button>
      </div>
    </div>
  );
}
