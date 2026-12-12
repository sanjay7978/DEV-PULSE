"use client";

import { Keyboard, LoaderCircle, Mic, MicOff, RotateCcw, SkipForward, Square, Volume2, VolumeX, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CodeView } from "@/components/report/proof/code-view";
import { ProofButton } from "@/components/report/proof/proof-context";
import { answerContextFor, answerMetrics, followUpFor, MOCK_LENGTHS, normalizeTranscript, ruleFeedback } from "@/lib/mock-interview";
import { codeGrounding, ruleAccuracy, vivaAnswerContext, vivaAuthorshipLabel } from "@/lib/viva";
import {
  type AnalysisResult,
  apiErrorSchema,
  type InterviewQuestion,
  interviewQuestionSetSchema,
  type MockAnswerFeedback,
  mockFeedbackResponseSchema,
  type InsightsSource,
  type VivaCodeMode,
  type VivaQuestion,
  vivaFeedbackResponseSchema,
  vivaQuestionsResponseSchema,
} from "@/lib/schemas";
import { prefersReducedMotion } from "@/lib/use-in-view";
import { cn } from "@/lib/utils";
import { Orb, type OrbMode } from "./orb";
import { CODE_CLASS, codeSegments, splitCode } from "./code-text";
import { Scorecard } from "./scorecard";
import { listen, type Listener, speak, speechSupport, stopSpeaking, useMicLevel } from "./use-speech";

export const OPEN_MOCK_INTERVIEW_EVENT = "devpulse:open-mock-interview";
export const OPEN_VIVA_EVENT = "devpulse:open-viva";
/** Stop listening after this much quiet once something has been said. */
const SILENCE_MS = 4_000;
/** A gentle nudge to wrap up, not a hard stop. */
const SOFT_LIMIT_S = 120;
/** Captions type out at this speed when the interviewer's voice is off. */
const CAPTION_CHARS_PER_SECOND = 55;

export type MockReport = Pick<AnalysisResult, "technologies" | "languageShare" | "projects" | "repositories" | "meta" | "profile">;

export interface AnswerRecord {
  index: number;
  question: InterviewQuestion;
  transcript: string;
  seconds: number | null;
  followUp: string | null;
  followUpTranscript: string | null;
  followUpSeconds: number | null;
}

/** One answer's feedback: the mock fields, plus the viva's accuracy line and code grounding. */
export type SessionAnswerFeedback = MockAnswerFeedback & { accuracy?: string | null; correctness?: number | null; grounding?: { named: string[]; share: number } };
export interface SessionFeedback {
  source: InsightsSource;
  answers: SessionAnswerFeedback[];
  note: string | null;
}

/** "mock" asks about the repos in general; "viva" shows a real snippet of the candidate's code with each question. */
export type SessionKind = "mock" | "viva";

type Phase = "setup" | "loading" | "asking" | "answering" | "submitting" | "done" | "error";
type Mode = "voice" | "type";

export function openMockInterview(): void {
  window.dispatchEvent(new Event(OPEN_MOCK_INTERVIEW_EVENT));
}

export function openViva(): void {
  window.dispatchEvent(new Event(OPEN_VIVA_EVENT));
}

async function readError(response: Response, fallback: string): Promise<string> {
  const data: unknown = await response.json().catch(() => null);
  const parsed = apiErrorSchema.safeParse(data);
  return parsed.success ? parsed.data.error.message : fallback;
}

/**
 * The voice mock interview. The interviewer reads questions about this
 * developer's own repos aloud, listens (or reads typed answers), asks one
 * follow-up when an answer is missing something, and ends with a scorecard.
 */
export function MockInterview({ username, report, kind = "mock" }: { username: string; report: MockReport; kind?: SessionKind }) {
  const viva = kind === "viva";
  /** Test ids and the event differ per kind: `mock-*` stays as it was, the viva gets `viva-*`. */
  const id = (name: string) => `${kind}-${name}`;
  const openEvent = viva ? OPEN_VIVA_EVENT : OPEN_MOCK_INTERVIEW_EVENT;
  const title = viva ? "AI Viva" : "Mock interview";
  const dialog = useRef<HTMLDialogElement>(null);
  const level = useRef(0);
  const listener = useRef<Listener | null>(null);
  const abort = useRef<AbortController | null>(null);
  const lastHeard = useRef(0);
  const answerStart = useRef(0);

  const [support, setSupport] = useState({ speak: false, listen: false });
  const [length, setLength] = useState<(typeof MOCK_LENGTHS)[number]>(3);
  const [mode, setMode] = useState<Mode>("type");
  const [voiceOn, setVoiceOn] = useState(true);
  const [micTest, setMicTest] = useState(false);
  const [micBlocked, setMicBlocked] = useState(false);

  const [phase, setPhase] = useState<Phase>("setup");
  const [error, setError] = useState<string | null>(null);
  const [questions, setQuestions] = useState<InterviewQuestion[]>([]);
  const [current, setCurrent] = useState(0);
  const [turn, setTurn] = useState<"main" | "follow">("main");
  const [prompt, setPrompt] = useState("");
  const [shown, setShown] = useState(0);
  const [promptCode, setPromptCode] = useState<Array<[number, number]>>([]);
  const [finalText, setFinalText] = useState("");
  const [interim, setInterim] = useState("");
  const [typed, setTyped] = useState("");
  const [elapsed, setElapsed] = useState(0);
  const [records, setRecords] = useState<AnswerRecord[]>([]);
  const [feedback, setFeedback] = useState<SessionFeedback | null>(null);
  const [codeMode, setCodeMode] = useState<VivaCodeMode>("public");
  const [vivaQuestions, setVivaQuestions] = useState<VivaQuestion[]>([]);
  const [vivaSet, setVivaSet] = useState<{ id: string; analyzedAt: string; partial: boolean } | null>(null);
  const [stage, setStage] = useState(0);
  const [confirmEnd, setConfirmEnd] = useState(false);

  const listening = phase === "answering" && mode === "voice";
  useMicLevel(listening || (phase === "setup" && micTest), level, () => {
    setMicBlocked(true);
    setMode("type");
    setMicTest(false);
  });

  const stopAll = useCallback(() => {
    listener.current?.stop();
    listener.current = null;
    abort.current?.abort();
    stopSpeaking();
  }, []);

  const reset = useCallback(() => {
    stopAll();
    setPhase("setup");
    setError(null);
    setQuestions([]);
    setVivaQuestions([]);
    setVivaSet(null);
    setCurrent(0);
    setTurn("main");
    setRecords([]);
    setFeedback(null);
    setConfirmEnd(false);
    setFinalText("");
    setInterim("");
    setTyped("");
  }, [stopAll]);

  useEffect(() => {
    const open = () => {
      const available = speechSupport();
      setSupport(available);
      setVoiceOn(available.speak);
      setMode((value) => (value === "voice" && !available.listen ? "type" : value));
      reset();
      if (!dialog.current?.open) dialog.current?.showModal();
    };
    window.addEventListener(openEvent, open);
    return () => window.removeEventListener(openEvent, open);
  }, [reset, openEvent]);

  // The viva's two loading stages: reading the code, then writing the questions.
  useEffect(() => {
    if (!viva || phase !== "loading") return;
    setStage(0);
    const timer = window.setTimeout(() => setStage(1), 2_500);
    return () => window.clearTimeout(timer);
  }, [viva, phase]);

  useEffect(() => stopAll, [stopAll]);

  // The answer timer and the silence check.
  useEffect(() => {
    if (phase !== "answering") return;
    const timer = window.setInterval(() => setElapsed(Math.round((performance.now() - answerStart.current) / 1_000)), 250);
    return () => window.clearInterval(timer);
  }, [phase]);

  function contextFor(question: InterviewQuestion, index: number) {
    const vivaQuestion = vivaQuestions[index];
    return vivaQuestion ? vivaAnswerContext(vivaQuestion) : answerContextFor(report, question);
  }

  // ---------------------------------------------------------------- the flow

  const beginAnswer = useCallback(() => {
    const now = performance.now();
    answerStart.current = now;
    lastHeard.current = now;
    setPhase("answering");
  }, []);

  function skipPrompt() {
    abort.current?.abort();
    setShown(prompt.length);
    beginAnswer();
  }

  const ask = useCallback(
    async (index: number, kind: "main" | "follow", raw: string) => {
      // `code` spans are spoken and typed without the backticks, then drawn in mono.
      const { text, code } = splitCode(raw);
      setCurrent(index);
      setTurn(kind);
      setPrompt(text);
      setPromptCode(code);
      setShown(0);
      setFinalText("");
      setInterim("");
      setTyped("");
      setElapsed(0);
      setPhase("asking");
      const controller = new AbortController();
      abort.current = controller;

      if (prefersReducedMotion() && !voiceOn) {
        setShown(text.length);
      } else if (voiceOn && support.speak) {
        await speak(text, {
          signal: controller.signal,
          onWord: (charIndex) => {
            if (controller.signal.aborted) return;
            setShown(charIndex);
            level.current = 0.85;
          },
        }).catch(() => undefined);
      } else {
        await new Promise<void>((resolve) => {
          const start = performance.now();
          const tick = () => {
            if (controller.signal.aborted) return resolve();
            const chars = Math.round(((performance.now() - start) / 1_000) * CAPTION_CHARS_PER_SECOND);
            setShown(chars);
            level.current = 0.5;
            if (chars >= text.length) resolve();
            else requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        });
      }
      if (controller.signal.aborted) return;
      setShown(text.length);
      beginAnswer();
    },
    [beginAnswer, support.speak, voiceOn],
  );

  // Start listening when it's the candidate's turn.
  useEffect(() => {
    if (!listening) return;
    const started = listen({
      onText: (final, guess) => {
        setFinalText(final);
        setInterim(guess);
        lastHeard.current = performance.now();
      },
      onError: (reason) => {
        setError(reason === "not-allowed" || reason === "service-not-allowed" ? "The microphone is blocked, so you can type your answers instead." : "Speech recognition stopped working, so you can type your answers instead.");
        setMicBlocked(reason === "not-allowed");
        setMode("type");
      },
    });
    if (!started) setMode("type");
    listener.current = started;
    return () => {
      started?.stop();
      listener.current = null;
    };
  }, [listening, current, turn]);

  async function submit(all: AnswerRecord[]) {
    stopAll();
    setPhase("submitting");
    const controller = new AbortController();
    abort.current = controller;
    const local = (note: string) => ({
      source: "rules" as const,
      note,
      answers: all.map((record) => {
        const context = contextFor(record.question, record.index);
        const metrics = record.transcript ? answerMetrics(record.transcript, record.seconds, context) : null;
        const base = { index: record.index, scores: null, ...ruleFeedback(record.question, metrics, context.repoTechnologies), source: "rules" as const };
        const snippet = viva ? vivaQuestions[record.index]?.snippet : undefined;
        if (!snippet) return base;
        const text = [record.transcript, record.followUpTranscript].filter(Boolean).join(" ");
        const grounding = codeGrounding(text, snippet);
        return { ...base, grounding, accuracy: record.transcript ? ruleAccuracy(grounding, snippet) : null, correctness: record.transcript ? null : 0 };
      }),
    });
    try {
      const response = await fetch(viva ? "/api/viva/feedback" : "/api/mock-interview/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          username,
          analyzedAt: vivaSet?.analyzedAt ?? report.meta.analyzedAt,
          ...(vivaSet ? { setId: vivaSet.id } : {}),
          answers: all.map((record) => ({ index: record.index, transcript: record.transcript, followUpTranscript: record.followUpTranscript, seconds: record.seconds })),
        }),
      });
      let outcome: SessionFeedback;
      if (!response.ok) {
        outcome = local(await readError(response, "Feedback couldn't be loaded, so this scorecard uses DevPulse's rules."));
      } else {
        const parsed = (viva ? vivaFeedbackResponseSchema : mockFeedbackResponseSchema).safeParse(await response.json());
        outcome = parsed.success ? { ...parsed.data, note: null } : local("Feedback couldn't be read, so this scorecard uses DevPulse's rules.");
      }
      if (controller.signal.aborted) return;
      setFeedback(outcome);
    } catch {
      if (controller.signal.aborted) return;
      setFeedback(local("You're offline, so this scorecard uses DevPulse's rules."));
    }
    setPhase("done");
  }

  function next(all: AnswerRecord[], index: number) {
    if (index + 1 < questions.length) void ask(index + 1, "main", questions[index + 1].question);
    else void submit(all);
  }

  function finishAnswer(skip = false) {
    listener.current?.stop();
    listener.current = null;
    const text = skip ? "" : normalizeTranscript(mode === "voice" ? `${finalText} ${interim}` : typed);
    const seconds = mode === "voice" && !skip ? Math.max(1, Math.round((performance.now() - answerStart.current) / 1_000)) : null;
    const question = questions[current];
    if (turn === "main") {
      const followUp = text ? followUpFor(question, answerMetrics(text, seconds, contextFor(question, current))) : null;
      const record: AnswerRecord = { index: current, question, transcript: text, seconds, followUp, followUpTranscript: null, followUpSeconds: null };
      const all = [...records.filter((item) => item.index !== current), record];
      setRecords(all);
      if (followUp) void ask(current, "follow", followUp);
      else next(all, current);
    } else {
      const all = records.map((item) => (item.index === current ? { ...item, followUpTranscript: text || null, followUpSeconds: seconds } : item));
      setRecords(all);
      next(all, current);
    }
  }

  function redo() {
    listener.current?.stop();
    setFinalText("");
    setInterim("");
    setTyped("");
    answerStart.current = performance.now();
    lastHeard.current = performance.now();
    setElapsed(0);
    // Restart listening by bouncing the phase.
    setPhase("asking");
    requestAnimationFrame(() => setPhase("answering"));
  }

  // Stop after a pause once something has been said.
  useEffect(() => {
    if (!listening) return;
    const check = window.setInterval(() => {
      if (finalText && performance.now() - lastHeard.current > SILENCE_MS) finishAnswer();
    }, 500);
    return () => window.clearInterval(check);
  });

  async function start() {
    setMicTest(false);
    setPhase("loading");
    setError(null);
    const controller = new AbortController();
    abort.current = controller;
    if (viva) return startViva(controller.signal);
    try {
      const response = await fetch("/api/interview-questions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username }), signal: controller.signal });
      if (!response.ok) {
        const reason = await readError(response, "Couldn't load the questions. Please try again.");
        if (controller.signal.aborted) return;
        setError(reason);
        setPhase("error");
        return;
      }
      const set = interviewQuestionSetSchema.safeParse(await response.json());
      if (controller.signal.aborted) return;
      if (!set.success || set.data.questions.length === 0) {
        setError("Couldn't load the questions. Please try again.");
        setPhase("error");
        return;
      }
      // Strength questions first: they're about the person's own repos.
      const ordered = [...set.data.questions.filter((item) => item.focus === "strength"), ...set.data.questions.filter((item) => item.focus === "gap")];
      const picked = ordered.slice(0, length);
      setQuestions(picked);
      setRecords([]);
      void askFirst(picked);
    } catch {
      if (controller.signal.aborted) return;
      setError("Network error. Please try again.");
      setPhase("error");
    }
  }

  async function startViva(signal: AbortSignal) {
    try {
      const response = await fetch("/api/viva/questions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username, codeMode }), signal });
      if (!response.ok) {
        const reason = await readError(response, "Couldn't load the questions. Please try again.");
        if (signal.aborted) return;
        setError(reason);
        setPhase("error");
        return;
      }
      const set = vivaQuestionsResponseSchema.safeParse(await response.json());
      if (signal.aborted) return;
      if (!set.success) {
        setError("Couldn't load the questions. Please try again.");
        setPhase("error");
        return;
      }
      if (set.data.questions.length === 0) {
        setError(set.data.reason ?? "There was no readable source code in your repositories to ask about yet.");
        setPhase("error");
        return;
      }
      const picked = set.data.questions.slice(0, length);
      const asked: InterviewQuestion[] = picked.map((item) => ({ question: item.question, focus: "strength", repo: item.repo, rationale: "" }));
      setVivaSet({ id: set.data.id, analyzedAt: set.data.analyzedAt, partial: set.data.partial });
      setVivaQuestions(picked);
      setQuestions(asked);
      setRecords([]);
      void ask(0, "main", asked[0].question);
    } catch {
      if (signal.aborted) return;
      setError("Network error. Please try again.");
      setPhase("error");
    }
  }

  // `ask` reads `questions` from state on later turns; the first turn passes them straight in.
  function askFirst(picked: InterviewQuestion[]) {
    void ask(0, "main", picked[0].question);
  }

  function onCancel(event: React.SyntheticEvent) {
    if (phase === "asking" || phase === "answering") {
      event.preventDefault();
      setConfirmEnd(true);
    }
  }

  function endEarly() {
    setConfirmEnd(false);
    const answered = records.filter((record) => record.transcript);
    if (answered.length === 0) {
      dialog.current?.close();
      return;
    }
    void submit(records);
  }

  const question = questions[current];
  const orbMode: OrbMode = phase === "asking" ? "speaking" : phase === "answering" ? "listening" : phase === "submitting" || phase === "loading" ? "thinking" : "idle";
  const liveWords = useMemo(() => normalizeTranscript(mode === "voice" ? `${finalText} ${interim}` : typed).split(/\s+/).filter(Boolean).length, [finalText, interim, typed, mode]);

  const pill =
    "inline-flex items-center gap-2 rounded-full border px-3.5 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--star-1)] disabled:cursor-not-allowed disabled:opacity-40";
  const on = "border-night-foreground bg-night-foreground text-night";
  const off = "border-night-border text-night-foreground hover:border-night-foreground";

  return (
    <dialog
      ref={dialog}
      aria-label={title}
      onCancel={onCancel}
      onClose={() => {
        stopAll();
        setMicTest(false);
        setPhase("setup");
      }}
      className="m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden bg-night p-0 text-night-foreground backdrop:bg-night dialog-in"
      data-testid={viva ? "viva-dialog" : "mock-interview"}
      data-phase={phase}
    >
      <div className="relative h-full overflow-y-auto">
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
          <div className="absolute -left-1/4 -top-1/3 size-[70vmax] rounded-full opacity-25 blur-3xl" style={{ background: "radial-gradient(circle, var(--star-2), transparent 60%)" }} />
          <div className="absolute -bottom-1/3 -right-1/4 size-[60vmax] rounded-full opacity-20 blur-3xl" style={{ background: "radial-gradient(circle, var(--star-5), transparent 60%)" }} />
        </div>

        <header className="sticky top-0 z-10 flex items-center gap-3 px-4 py-3 sm:px-6">
          <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-night-muted">{title} · @{username}</p>
          {questions.length > 0 && phase !== "done" && phase !== "setup" && (
            <div className="ml-2 flex gap-1" aria-label={`Question ${current + 1} of ${questions.length}`}>
              {questions.map((_, index) => (
                <span key={index} className={cn("h-1 w-6 rounded-full", index < current ? "bg-night-foreground" : index === current ? "bg-[color:var(--star-1)]" : "bg-night-foreground/20")} />
              ))}
            </div>
          )}
          <button
            type="button"
            onClick={() => (phase === "asking" || phase === "answering" ? setConfirmEnd(true) : dialog.current?.close())}
            className="ml-auto grid size-9 place-items-center rounded-full text-night-foreground/85 hover:bg-night-foreground/10 focus-visible:outline-2 focus-visible:outline-[color:var(--star-1)]"
            aria-label={`Close the ${title}`}
          >
            <X aria-hidden="true" className="size-5" />
          </button>
        </header>

        <div className="relative">
          {phase === "done" && feedback ? (
            <Scorecard kind={kind} username={username} report={report} records={records} feedback={feedback} vivaQuestions={vivaQuestions} onRestart={reset} />
          ) : (
            <div className={cn("mx-auto flex min-h-full flex-col items-center px-5 pb-10 pt-4 text-center sm:px-8", viva ? "max-w-3xl" : "max-w-2xl")}>
              <Orb mode={orbMode} level={level} size={phase === "setup" ? 180 : viva ? 120 : 220} className="mt-2 shrink-0" />

              {phase === "setup" && (
                <div className="mt-6 w-full" data-testid={id("setup")}>
                  {viva ? (
                    <>
                      <h2 className="font-display text-4xl leading-tight sm:text-5xl">AI Viva</h2>
                      <p className="mx-auto mt-3 max-w-md text-sm text-night-muted">
                        Answer questions about public code excerpts by typing or speaking. Your scorecard includes a separate code correctness grade when AI feedback is available.
                      </p>
                    </>
                  ) : (
                    <>
                      <h2 className="font-display text-4xl leading-tight sm:text-5xl">
                        Practice <span className="italic text-[color:var(--star-2)]">out loud</span>
                      </h2>
                      <p className="mx-auto mt-3 max-w-md text-sm text-night-muted">
                        The interviewer asks about your own repositories, listens, and may ask one follow-up. You get a scorecard at the end.
                      </p>
                    </>
                  )}

                  <div className="mx-auto mt-8 grid max-w-md gap-5 text-left">
                    {viva && (
                      <fieldset>
                        <legend className="font-mono text-[11px] uppercase tracking-[0.18em] text-night-muted">Code selection</legend>
                        <div className="mt-2 flex flex-wrap gap-2">
                          <button type="button" aria-pressed={codeMode === "public"} onClick={() => setCodeMode("public")} className={cn(pill, codeMode === "public" ? on : off)}>
                            Public excerpts
                          </button>
                          <button type="button" aria-pressed={codeMode === "commit"} onClick={() => setCodeMode("commit")} className={cn(pill, codeMode === "commit" ? on : off)}>
                            Commit-backed excerpts
                          </button>
                        </div>
                        {codeMode === "commit" && (
                          <p className="mt-2 text-xs text-night-muted">Uses excerpts where Git blame links a majority of code lines to this profile. Git records the last change to a line and can miss shared work.</p>
                        )}
                      </fieldset>
                    )}
                    <fieldset>
                      <legend className="font-mono text-[11px] uppercase tracking-[0.18em] text-night-muted">Questions</legend>
                      <div className="mt-2 flex gap-2">
                        {MOCK_LENGTHS.map((value) => (
                          <button key={value} type="button" aria-pressed={length === value} onClick={() => setLength(value)} className={cn(pill, length === value ? on : off)}>
                            {value} questions
                          </button>
                        ))}
                      </div>
                    </fieldset>
                    <fieldset>
                      <legend className="font-mono text-[11px] uppercase tracking-[0.18em] text-night-muted">Answer by</legend>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button type="button" aria-pressed={mode === "voice"} disabled={!support.listen || micBlocked} onClick={() => setMode("voice")} className={cn(pill, mode === "voice" ? on : off)}>
                          <Mic aria-hidden="true" className="size-4" /> Speaking
                        </button>
                        <button type="button" aria-pressed={mode === "type"} onClick={() => setMode("type")} className={cn(pill, mode === "type" ? on : off)}>
                          <Keyboard aria-hidden="true" className="size-4" /> Typing
                        </button>
                        <button
                          type="button"
                          aria-pressed={voiceOn}
                          disabled={!support.speak}
                          onClick={() => setVoiceOn((value) => !value)}
                          className={cn(pill, off, "ml-auto")}
                          aria-label={voiceOn ? "Interviewer voice on" : "Interviewer voice off"}
                        >
                          {voiceOn ? <Volume2 aria-hidden="true" className="size-4" /> : <VolumeX aria-hidden="true" className="size-4" />}
                          Voice {voiceOn ? "on" : "off"}
                        </button>
                      </div>
                      {!support.listen && <p className="mt-2 text-xs text-night-muted">This browser can&apos;t turn speech into text. Chrome, Edge and Safari can; here you can type.</p>}
                      {micBlocked && <p className="mt-2 text-xs text-night-muted">The microphone is blocked for this site, so you&apos;ll type your answers.</p>}
                    </fieldset>
                    {mode === "voice" && (
                      <div className="flex items-center gap-3">
                        <button type="button" onClick={() => setMicTest((value) => !value)} className={cn(pill, micTest ? on : off)}>
                          {micTest ? <MicOff aria-hidden="true" className="size-4" /> : <Mic aria-hidden="true" className="size-4" />}
                          {micTest ? "Stop mic test" : "Test my mic"}
                        </button>
                        {micTest && <LevelMeter level={level} />}
                      </div>
                    )}
                    <p className="rounded-xl border border-night-border/80 bg-night/60 p-3 text-xs leading-relaxed text-night-muted">
                      {mode === "voice"
                        ? "Your browser turns your speech into text (Chrome does this on Google's servers). DevPulse never receives audio: only the text of your answers is sent, once, for feedback, and it isn't stored."
                        : "Only the text of your answers is sent, once, for feedback, and it isn't stored."}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={start}
                    className="mt-8 inline-flex items-center gap-2 rounded-full bg-night-foreground px-6 py-3 text-sm font-semibold text-night transition-transform hover:scale-[1.03] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--star-1)]"
                    data-testid={id("start")}
                  >
                    {viva ? "Start the viva" : "Start the interview"}
                  </button>
                </div>
              )}

              {phase === "loading" && (
                <p className="mt-8 text-night-muted" role="status">
                  {viva ? (stage === 0 ? "Reading public code…" : "Writing questions…") : "Preparing questions about your repositories…"}
                </p>
              )}

              {phase === "error" && (
                <div className="mt-8" role="alert">
                  <p className="text-night-foreground">{error}</p>
                  <button type="button" onClick={reset} className={cn(pill, off, "mt-4")}>
                    Back
                  </button>
                </div>
              )}

              {(phase === "asking" || phase === "answering") && question && (
                <div className="mt-6 w-full">
                  <div className="flex flex-wrap items-center justify-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] text-night-muted">
                    <span>
                      {turn === "follow" ? "Follow-up" : `Question ${current + 1} of ${questions.length}`}
                    </span>
                    {question.repo && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-night-border px-2 py-0.5 normal-case tracking-normal text-night-foreground">
                        {question.repo}
                        {!viva && <ProofButton target={{ repo: question.repo }} className="text-night-muted hover:bg-night-foreground/10 hover:text-night-foreground" />}
                      </span>
                    )}
                  </div>
                  {viva && vivaQuestions[current] && (
                    <VivaSnippet key={current} snippet={vivaQuestions[current].snippet} />
                  )}
                  {vivaSet?.partial && <p className="mt-2 text-xs text-night-muted">Some repository evidence was unavailable. These questions cover the excerpts GitHub returned.</p>}
                  <p className={cn("mx-auto mt-4 max-w-xl font-display leading-tight", viva ? "text-[clamp(1.25rem,3.2vw,1.75rem)]" : "text-[clamp(1.6rem,4.5vw,2.4rem)]")} data-testid={id("question")} aria-live="polite">
                    {codeSegments(prompt, promptCode, phase === "answering" ? prompt.length : shown).map((segment, index) => (
                      <span
                        key={index}
                        aria-hidden={segment.pending || undefined}
                        className={cn(
                          segment.code && CODE_CLASS,
                          segment.pending && "text-night-foreground/20",
                        )}
                      >
                        {segment.text}
                      </span>
                    ))}
                  </p>

                  {phase === "asking" && (
                    <button type="button" onClick={skipPrompt} className={cn(pill, off, "mt-6")}>
                      <SkipForward aria-hidden="true" className="size-4" /> Skip to my answer
                    </button>
                  )}

                  {phase === "answering" && (
                    <div className="mx-auto mt-6 max-w-xl text-left">
                      {mode === "voice" ? (
                        <div className="min-h-28 rounded-2xl border border-night-border bg-night/70 p-4 text-[15px] leading-relaxed" aria-live="polite" data-testid={id("transcript")}>
                          {finalText || interim ? (
                            <>
                              <span>{finalText}</span> <span className="text-night-muted">{interim}</span>
                            </>
                          ) : (
                            <span className="text-night-muted">Listening… start whenever you&apos;re ready.</span>
                          )}
                        </div>
                      ) : (
                        <textarea
                          autoFocus
                          value={typed}
                          onChange={(event) => {
                            setTyped(event.target.value);
                            level.current = Math.min(1, level.current + 0.2);
                          }}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                              event.preventDefault();
                              finishAnswer();
                            }
                          }}
                          maxLength={3_000}
                          rows={6}
                          aria-label="Your answer"
                          placeholder="Type your answer as you'd say it…"
                          className="w-full resize-none rounded-2xl border border-night-border bg-night/70 p-4 text-[15px] leading-relaxed text-night-foreground placeholder:text-night-muted focus:border-[color:var(--star-1)] focus:outline-none"
                        />
                      )}
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <span className={cn("font-mono text-xs tabular-nums", elapsed > SOFT_LIMIT_S ? "text-[color:var(--star-4)]" : "text-night-muted")}>
                          {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, "0")}
                          {elapsed > SOFT_LIMIT_S && " · time to wrap up"}
                        </span>
                        <span className="font-mono text-xs text-night-muted">· {liveWords} words</span>
                        <span className="ml-auto flex gap-2">
                          <button type="button" onClick={() => finishAnswer(true)} className={cn(pill, off)}>
                            <SkipForward aria-hidden="true" className="size-4" /> Skip
                          </button>
                          <button type="button" onClick={redo} className={cn(pill, off)}>
                            <RotateCcw aria-hidden="true" className="size-4" /> Redo
                          </button>
                          <button type="button" onClick={() => finishAnswer()} className={cn(pill, on)} data-testid={id("done")}>
                            <Square aria-hidden="true" className="size-3.5 fill-current" /> Done
                          </button>
                        </span>
                      </div>
                      {mode === "voice" && <p className="mt-2 text-xs text-night-muted">I&apos;ll move on after a few seconds of quiet.</p>}
                      {error && <p className="mt-2 text-xs text-[color:var(--star-4)]">{error}</p>}
                    </div>
                  )}
                </div>
              )}

              {phase === "submitting" && (
                <p className="mt-8 inline-flex items-center gap-2 text-night-muted" role="status">
                  <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> Reading your answers…
                </p>
              )}
            </div>
          )}
        </div>

        {confirmEnd && (
          <div className="fixed inset-x-0 bottom-0 z-20 border-t border-night-border bg-night/95 p-4 backdrop-blur" role="alertdialog" aria-label={viva ? "End the viva?" : "End the interview?"}>
            <div className="mx-auto flex max-w-2xl flex-wrap items-center gap-3">
              <p className="mr-auto text-sm">{viva ? "End the viva now?" : "End the interview now?"}</p>
              <button type="button" onClick={() => setConfirmEnd(false)} className={cn(pill, off)} autoFocus>
                Keep going
              </button>
              <button type="button" onClick={endEarly} className={cn(pill, on)}>
                {records.some((record) => record.transcript) ? "End and get feedback" : "End"}
              </button>
            </div>
          </div>
        )}
      </div>
    </dialog>
  );
}

function LevelMeter({ level }: { level: React.RefObject<number> }) {
  const bar = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let frame = 0;
    const tick = () => {
      if (bar.current) bar.current.style.width = `${Math.round(level.current * 100)}%`;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [level]);
  return (
    <span className="h-2 w-40 overflow-hidden rounded-full bg-night-border" role="img" aria-label="Microphone level">
      <span ref={bar} className="block h-full rounded-full bg-[color:var(--star-1)]" style={{ width: "0%" }} />
    </span>
  );
}

/** The lines a viva question is about: capped in height and scrolled so the first highlighted line is in view. */
function VivaSnippet({ snippet }: { snippet: VivaQuestion["snippet"] }) {
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const container = body.current;
    const hit = container?.querySelector<HTMLElement>("tr[data-hit]");
    if (container && hit) container.scrollTop = Math.max(0, hit.offsetTop - 24);
  }, []);
  return (
    <div className="dark mx-auto mt-4 max-w-2xl text-left text-foreground" data-testid="viva-snippet">
      <CodeView snippet={{ ...snippet, kind: "file", reason: "" }} bodyRef={body} bodyClassName="relative max-h-[min(15rem,32vh)] overflow-y-auto" />
      <p className="mt-1.5 text-xs text-night-muted">Public repository excerpt · {vivaAuthorshipLabel(snippet.authorship)}</p>
    </div>
  );
}
