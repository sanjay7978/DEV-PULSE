"use client";

import { Building2, CircleAlert, Clock, LoaderCircle, LogIn, RotateCcw, Search, UserX } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { ReportSkeleton } from "@/components/report/hub/report-skeleton";
import { Report } from "@/components/report/report";
import { Button } from "@/components/ui/button";
import { AnalyzeError, requestAnalysis } from "@/lib/analyze-client";
import { isRoleId } from "@/engine/roles";
import { EXAMPLE_PROFILES } from "@/lib/example-profiles";
import { type AnalysisResult, type AnalysisStage, githubUsernameSchema, type HistoryEntry } from "@/lib/schemas";
import { AnalysisProgress } from "./analysis-progress";
import { HistoryPanel } from "./history-panel";

type State =
  | { status: "idle" }
  | { status: "loading"; username: string; stage: AnalysisStage | null }
  | { status: "error"; username: string; error: AnalyzeError }
  | { status: "done"; result: AnalysisResult };

const EXAMPLES = EXAMPLE_PROFILES.slice(0, 3);

function initialRole() {
  const role = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("role");
  return isRoleId(role) ? role : "general";
}

function ErrorState({ error, onRetry }: { error: AnalyzeError; onRetry: () => void }) {
  const variants: Partial<Record<AnalyzeError["code"], { icon: typeof CircleAlert; title: string }>> = {
    GITHUB_USER_NOT_FOUND: { icon: UserX, title: "User not found" },
    GITHUB_ORGANIZATION: { icon: Building2, title: "That's an organization" },
    RATE_LIMITED: { icon: Clock, title: "Analysis limit reached" },
    GITHUB_RATE_LIMITED: { icon: Clock, title: "GitHub is rate-limiting us" },
    UNAUTHORIZED: { icon: LogIn, title: "Session expired" },
  };
  const { icon: Icon, title } = variants[error.code] ?? { icon: CircleAlert, title: "Analysis failed" };
  const retryable = !["GITHUB_USER_NOT_FOUND", "GITHUB_ORGANIZATION", "RATE_LIMITED", "UNAUTHORIZED", "VALIDATION_ERROR"].includes(error.code);

  return (
    <div role="alert" className="rounded-xl border border-border bg-card p-6 sm:p-8">
      <Icon aria-hidden="true" className="size-6 text-danger" />
      <h2 className="mt-3 text-lg font-semibold">{title}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{error.message}</p>
      <div className="mt-5 flex gap-3">
        {error.code === "UNAUTHORIZED" ? (
          <Button asChild>
            <a href="/api/auth/login">Sign in again</a>
          </Button>
        ) : (
          retryable && (
            <Button type="button" variant="outline" onClick={onRetry}>
              <RotateCcw aria-hidden="true" className="size-4" />
              Try again
            </Button>
          )
        )}
      </div>
    </div>
  );
}

function toHistoryEntry(result: AnalysisResult): HistoryEntry {
  return {
    username: result.profile.username.toLowerCase(),
    displayName: result.profile.name ?? result.profile.username,
    avatarUrl: result.profile.avatarUrl,
    score: result.score,
    lastAnalyzedAt: new Date().toISOString(),
  };
}

export function Analyzer({ initialHistory = [] }: { initialHistory?: HistoryEntry[] }) {
  const [input, setInput] = useState("");
  const [history, setHistory] = useState<HistoryEntry[]>(initialHistory);
  const [validation, setValidation] = useState<string | null>(null);
  const [state, setState] = useState<State>({ status: "idle" });
  const resultRef = useRef<HTMLDivElement>(null);

  const run = useCallback(async (raw: string) => {
    const parsed = githubUsernameSchema.safeParse(raw);
    if (!parsed.success) {
      setValidation(parsed.error.issues[0]?.message ?? "Invalid GitHub username");
      return;
    }
    const username = parsed.data;
    setValidation(null);
    setInput(username);
    setState({ status: "loading", username, stage: null });
    // Keep the URL shareable within the dashboard (refresh re-opens the cached report).
    const url = new URL(window.location.href);
    url.searchParams.set("u", username);
    window.history.replaceState(null, "", url); // keeps ?role= if present

    try {
      const result = await requestAnalysis(username, (stage) =>
        setState((current) => (current.status === "loading" ? { ...current, stage } : current)),
      );
      setState({ status: "done", result });
      const entry = toHistoryEntry(result);
      setHistory((current) => [entry, ...current.filter((item) => item.username !== entry.username)].slice(0, 12));
    } catch (error) {
      setState({
        status: "error",
        username,
        error: error instanceof AnalyzeError ? error : new AnalyzeError("Something went wrong. Please try again.", "BAD_RESPONSE"),
      });
    }
  }, []);

  // Deep link: /dashboard?u=<username>
  useEffect(() => {
    const username = new URLSearchParams(window.location.search).get("u");
    if (username) void run(username);
  }, [run]);

  // Move focus to the result so keyboard and screen-reader users land on it.
  useEffect(() => {
    if (state.status === "done" || state.status === "error") resultRef.current?.focus();
  }, [state.status]);

  async function removeFromHistory(username: string) {
    const previous = history;
    setHistory((current) => current.filter((item) => item.username !== username));
    const response = await fetch(`/api/history/${encodeURIComponent(username)}`, { method: "DELETE" }).catch(() => null);
    if (!response?.ok) setHistory(previous);
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state.status !== "loading") void run(input);
  }

  const loading = state.status === "loading";

  return (
    <div className="space-y-8">
      <form onSubmit={onSubmit} noValidate className="max-w-3xl" data-print-hide>
        {/* A terminal window: the prompt is the input. */}
        <div className="overflow-hidden rounded-xl border border-border bg-[var(--night)] text-[var(--night-foreground)] shadow-[var(--shadow-glow)] transition-[border-color,box-shadow] focus-within:border-primary focus-within:shadow-[0_0_0_4px_color-mix(in_oklab,var(--primary)_16%,transparent)]">
          <div className="flex items-center gap-1.5 border-b border-[var(--night-border)] px-3 py-2">
            <span aria-hidden="true" className="size-2.5 rounded-full bg-[#ff5f57]" />
            <span aria-hidden="true" className="size-2.5 rounded-full bg-[#febc2e]" />
            <span aria-hidden="true" className="size-2.5 rounded-full bg-[#28c840]" />
            <label htmlFor="github-username" className="ml-2 font-mono text-[11px] text-[var(--night-muted)]">
              GitHub username
            </label>
          </div>
          <div className="flex flex-col gap-2 p-2 sm:flex-row sm:items-center">
            <div className="flex flex-1 items-center gap-2 pl-2">
              <span aria-hidden="true" className="shrink-0 font-mono text-sm">
                <span className="text-[var(--star-1)]">$</span> <span className="text-[var(--night-muted)]">devpulse analyze</span>
              </span>
              <input
                id="github-username"
                name="username"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="username"
                value={input}
                disabled={loading}
                aria-invalid={validation ? true : undefined}
                aria-describedby={validation ? "username-error" : "username-hint"}
                onChange={(event) => {
                  setInput(event.target.value.replace(/^@|^https?:\/\/github\.com\//i, ""));
                  setValidation(null);
                }}
                className="h-11 min-w-0 flex-1 bg-transparent font-mono text-sm text-[var(--star-2)] caret-[var(--star-1)] placeholder:text-[var(--night-muted)] disabled:opacity-60"
                style={{ outline: "none" }}
              />
            </div>
            <Button type="submit" size="lg" disabled={loading || !input.trim()} className="sm:min-w-44">
              {loading ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : <Search aria-hidden="true" className="size-4" />}
              {loading ? "Analyzing…" : "Analyze profile"}
            </Button>
          </div>
        </div>
        {validation ? (
          <p id="username-error" className="mt-2 font-mono text-sm text-danger">
            ✗ {validation}
          </p>
        ) : (
          <p id="username-hint" className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            Try
            {EXAMPLES.map((example) => (
              <button
                key={example}
                type="button"
                disabled={loading}
                onClick={() => void run(example)}
                className="rounded-full border border-border bg-card px-2.5 py-1 font-mono text-foreground transition-colors hover:border-primary hover:text-primary"
              >
                {example}
              </button>
            ))}
          </p>
        )}
      </form>

      <section aria-labelledby="history-heading" data-print-hide>
        <h2 id="history-heading" className="mb-3 flex items-center gap-2 text-sm font-semibold">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-primary" />
          Recent analyses
        </h2>
        <HistoryPanel entries={history} disabled={loading} onOpen={(username) => void run(username)} onRemove={(username) => void removeFromHistory(username)} />
      </section>

      <div ref={resultRef} tabIndex={-1} className="outline-none">
        {state.status === "loading" && (
          <>
            <AnalysisProgress stage={state.stage} username={state.username} />
            <ReportSkeleton />
          </>
        )}
        {state.status === "error" && <ErrorState error={state.error} onRetry={() => void run(state.username)} />}
        {state.status === "done" && <Report result={state.result} initialRole={initialRole()} interviewQuestions />}
      </div>
    </div>
  );
}
