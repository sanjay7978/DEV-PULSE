"use client";

import { CircleAlert, LogIn, RotateCcw, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { ReportSkeleton } from "@/components/report/hub/report-skeleton";
import { Button } from "@/components/ui/button";
import { AnalyzeError, requestAnalysis } from "@/lib/analyze-client";
import type { AnalysisStage } from "@/lib/schemas";
import { AnalysisProgress } from "./analysis-progress";

type State = { status: "idle" } | { status: "loading"; stage: AnalysisStage | null } | { status: "error"; error: AnalyzeError };

/**
 * The "No report yet" card for signed-out visitors: one free analysis a day,
 * no sign-in. The result is stored like any other, so the page reloads into
 * the full report (and its share link works). `autoStart` runs it straight
 * away (the landing search sends visitors here with ?run=1).
 */
export function FreeAnalysis({ username, autoStart = false }: { username: string; autoStart?: boolean }) {
  const router = useRouter();
  const [state, setState] = useState<State>({ status: "idle" });
  const [refreshing, startRefresh] = useTransition();
  const started = useRef(false);

  const run = useCallback(async () => {
    setState({ status: "loading", stage: null });
    try {
      await requestAnalysis(username, (stage) => setState({ status: "loading", stage }));
      // The report is stored now: re-render the page on the server to show it.
      startRefresh(() => router.refresh());
    } catch (error) {
      setState({ status: "error", error: error instanceof AnalyzeError ? error : new AnalyzeError("Analysis failed. Please try again.", "NETWORK_ERROR") });
    }
  }, [router, username]);

  useEffect(() => {
    if (!autoStart || started.current) return;
    started.current = true;
    // Drop ?run=1 so a reload doesn't start another analysis.
    window.history.replaceState(null, "", window.location.pathname + window.location.hash);
    void run();
  }, [autoStart, run]);

  if (state.status === "loading" || refreshing) {
    return (
      <div className="text-left" data-testid="free-analysis-running">
        <AnalysisProgress stage={state.status === "loading" ? state.stage : "insights"} username={username} />
        <ReportSkeleton />
      </div>
    );
  }

  if (state.status === "error") {
    const limited = state.error.code === "ANON_LIMIT";
    return (
      <div role="alert" className="mx-auto max-w-lg rounded-xl border border-border bg-card p-8 text-center" data-testid={limited ? "free-analysis-limit" : "free-analysis-error"}>
        {limited ? <LogIn aria-hidden="true" className="mx-auto size-6 text-primary" /> : <CircleAlert aria-hidden="true" className="mx-auto size-6 text-danger" />}
        <h2 className="mt-3 text-lg font-semibold">{limited ? "Today's free analysis is used" : "Analysis failed"}</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {limited ? "Sign in with Google to analyze as many profiles as you like. It's free." : state.error.message}
        </p>
        <div className="mt-6 flex justify-center gap-3">
          {limited ? (
            <Button asChild>
              <a href="/api/auth/login">Sign in to analyze @{username}</a>
            </Button>
          ) : (
            <>
              <Button type="button" variant="outline" onClick={() => void run()}>
                <RotateCcw aria-hidden="true" className="size-4" />
                Try again
              </Button>
              <Button asChild variant="ghost">
                <a href="/api/auth/login">Sign in</a>
              </Button>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-lg rounded-xl border border-border bg-card p-8 text-center" data-testid="free-analysis">
      <p className="text-sm font-semibold">No report yet</p>
      <h1 className="mt-2 font-display text-4xl">@{username}</h1>
      <p className="mt-3 text-sm text-muted-foreground">
        Nobody has analyzed this profile with the current scoring version. Run it now: no sign-in needed for your first analysis of the day, and it takes about 15
        seconds.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Button type="button" onClick={() => void run()} data-testid="free-analysis-start">
          <Sparkles aria-hidden="true" className="size-4" />
          Analyze @{username} free
        </Button>
        <Button asChild variant="outline">
          <a href="/api/auth/login">Sign in for more</a>
        </Button>
      </div>
      <p className="mt-3 text-xs text-subtle-foreground">1 free analysis a day without an account.</p>
    </div>
  );
}
