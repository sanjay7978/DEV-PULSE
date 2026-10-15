import { Check, LoaderCircle } from "lucide-react";
import { ANALYSIS_STAGES, type AnalysisStage } from "@/lib/schemas";
import { cn } from "@/lib/utils";

const STAGE_LABELS: Record<AnalysisStage, { label: string; detail: string }> = {
  fetching: { label: "Fetching repositories", detail: "Profile, repos, manifests, and the contribution calendar via GitHub GraphQL" },
  detecting: { label: "Detecting technologies", detail: "From dependencies, config files, and CI workflows" },
  scoring: { label: "Scoring", detail: "Weighting repos and collecting evidence for every point" },
  insights: { label: "Generating insights", detail: "AI summary, checked against the evidence" },
};

/** Staged progress driven by real server events, not a timer. */
export function AnalysisProgress({ stage, username }: { stage: AnalysisStage | null; username: string }) {
  const current = stage ? ANALYSIS_STAGES.indexOf(stage) : -1;

  return (
    <div role="status" aria-live="polite" className="rounded-xl border border-border bg-card p-6 sm:p-8">
      <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-subtle-foreground">Analyzing</p>
      <p className="mt-1 font-display text-3xl">@{username}</p>
      <ol className="mt-6 space-y-4">
        {ANALYSIS_STAGES.map((key, index) => {
          const state = index < current ? "done" : index === current ? "active" : "pending";
          return (
            <li key={key} className="flex gap-3" aria-current={state === "active" ? "step" : undefined}>
              <span
                className={cn(
                  "mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border",
                  state === "done" && "border-primary bg-primary text-primary-foreground",
                  state === "active" && "border-primary text-primary",
                  state === "pending" && "border-border-strong",
                )}
              >
                {state === "done" && <Check aria-hidden="true" className="size-3" />}
                {state === "active" && <LoaderCircle aria-hidden="true" className="size-3 animate-spin" />}
              </span>
              <div>
                <p className={cn("text-sm font-medium", state === "pending" && "text-subtle-foreground")}>
                  {STAGE_LABELS[key].label}
                  <span className="sr-only">{state === "done" ? " (done)" : state === "active" ? " (in progress)" : ""}</span>
                </p>
                <p className="text-xs text-muted-foreground">{STAGE_LABELS[key].detail}</p>
              </div>
            </li>
          );
        })}
      </ol>
      <p className="mt-6 text-xs text-subtle-foreground">Usually 5–20 seconds. Results are cached for 24 hours.</p>
    </div>
  );
}
