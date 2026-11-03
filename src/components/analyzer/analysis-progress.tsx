"use client";

import { Check, LoaderCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ANALYSIS_STAGES, type AnalysisStage } from "@/lib/schemas";
import { cn } from "@/lib/utils";

const STAGE_LABELS: Record<AnalysisStage, { label: string; detail: string }> = {
  fetching: { label: "Fetching repositories", detail: "Profile, repos, manifests, and the contribution calendar via GitHub GraphQL" },
  detecting: { label: "Detecting technologies", detail: "From dependencies, config files, and CI workflows" },
  scoring: { label: "Scoring", detail: "Weighting repos and collecting evidence for every point" },
  insights: { label: "Generating insights", detail: "AI summary, checked against the evidence" },
};

const seconds = (ms: number) => `${Math.max(0, Math.round(ms / 1000))}s`;

/**
 * Staged progress driven by real server events, not a timer, laid out like a
 * GitHub Actions job: one step per stage, with how long each one took.
 */
export function AnalysisProgress({ stage, username }: { stage: AnalysisStage | null; username: string }) {
  const current = stage ? ANALYSIS_STAGES.indexOf(stage) : -1;
  const started = useRef(new Map<number, number>());
  const [now, setNow] = useState(() => Date.now());

  // Record when each stage started, so finished steps show their duration.
  useEffect(() => {
    if (current >= 0 && !started.current.has(current)) started.current.set(current, Date.now());
  }, [current]);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, []);

  const duration = (index: number): string | null => {
    const start = started.current.get(index);
    if (start === undefined) return null;
    const end = started.current.get(index + 1) ?? now;
    return seconds(end - start);
  };

  return (
    <div role="status" aria-live="polite" className="overflow-hidden rounded-md border border-border bg-card">
      <div className="flex items-center gap-3 border-b border-border bg-muted/50 px-4 py-3">
        <span aria-hidden="true" className="grid size-4 place-items-center">
          <span className="size-2.5 animate-pulse rounded-full bg-warning" />
        </span>
        <p className="min-w-0 flex-1 text-sm">
          <span className="font-semibold">analyze</span> <span className="text-subtle-foreground">·</span>{" "}
          <span className="font-mono text-muted-foreground">@{username}</span>
        </p>
        <span className="font-mono text-xs tabular-nums text-subtle-foreground">
          {Math.max(0, current)}/{ANALYSIS_STAGES.length} steps
        </span>
      </div>
      <ol className="divide-y divide-border">
        {ANALYSIS_STAGES.map((key, index) => {
          const state = index < current ? "done" : index === current ? "active" : "pending";
          const time = state === "pending" ? null : duration(index);
          return (
            <li key={key} className={cn("flex items-start gap-3 px-4 py-3", state === "active" && "bg-accent-soft/40")} aria-current={state === "active" ? "step" : undefined}>
              <span className="mt-0.5 grid size-4 shrink-0 place-items-center">
                {state === "done" && <Check aria-hidden="true" className="size-4 text-primary" />}
                {state === "active" && <LoaderCircle aria-hidden="true" className="size-4 animate-spin text-warning" />}
                {state === "pending" && <span aria-hidden="true" className="size-3 rounded-full border border-border-strong" />}
              </span>
              <div className="min-w-0 flex-1">
                <p className={cn("text-sm", state === "pending" ? "text-subtle-foreground" : "font-medium")}>
                  {STAGE_LABELS[key].label}
                  <span className="sr-only">{state === "done" ? " (done)" : state === "active" ? " (in progress)" : ""}</span>
                </p>
                <p className="text-xs text-muted-foreground">{STAGE_LABELS[key].detail}</p>
              </div>
              {time && <span className="font-mono text-xs tabular-nums text-subtle-foreground">{time}</span>}
            </li>
          );
        })}
      </ol>
      <p className="border-t border-border px-4 py-2.5 text-xs text-subtle-foreground">Usually 5–20 seconds. Results are cached for 24 hours.</p>
    </div>
  );
}
