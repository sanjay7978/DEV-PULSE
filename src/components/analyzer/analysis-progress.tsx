import { Check, LoaderCircle } from "lucide-react";
import { ANALYSIS_STAGES, type AnalysisStage } from "@/lib/schemas";
import { cn } from "@/lib/utils";

const STAGE_LABELS: Record<AnalysisStage, { label: string; detail: string }> = {
  fetching: { label: "Fetching repositories", detail: "Profile, repos, manifests, and the contribution calendar via GitHub GraphQL" },
  detecting: { label: "Detecting technologies", detail: "From dependencies, config files, and CI workflows" },
  scoring: { label: "Scoring", detail: "Weighting repos and collecting evidence for every point" },
  insights: { label: "Generating insights", detail: "AI summary, checked against the evidence" },
};

/** Staged progress driven by real server events, not a timer, printed like a CLI log. */
export function AnalysisProgress({ stage, username }: { stage: AnalysisStage | null; username: string }) {
  const current = stage ? ANALYSIS_STAGES.indexOf(stage) : -1;
  const done = Math.max(0, current);

  return (
    <div role="status" aria-live="polite" className="overflow-hidden rounded-xl border border-border bg-[var(--night)] text-[var(--night-foreground)] shadow-[var(--shadow-glow)]">
      <div className="flex items-center gap-1.5 border-b border-[var(--night-border)] px-3 py-2">
        <span aria-hidden="true" className="size-2.5 rounded-full bg-[#ff5f57]" />
        <span aria-hidden="true" className="size-2.5 rounded-full bg-[#febc2e]" />
        <span aria-hidden="true" className="size-2.5 rounded-full bg-[#28c840]" />
        <span className="ml-2 font-mono text-[11px] text-[var(--night-muted)]">Analyzing</span>
        <span className="ml-auto font-mono text-[11px] tabular-nums text-[var(--night-muted)]">
          {done}/{ANALYSIS_STAGES.length}
        </span>
      </div>
      {/* A progress bar along the top of the log. */}
      <div aria-hidden="true" className="h-0.5 bg-[var(--night-border)]">
        <div className="h-full bg-gradient-to-r from-[var(--contrib-3)] to-[var(--star-1)] shadow-[0_0_10px_var(--star-1)] transition-[width] duration-700 ease-out" style={{ width: `${((done + 0.5) / ANALYSIS_STAGES.length) * 100}%` }} />
      </div>
      <div className="p-5 font-mono text-sm sm:p-6">
        <p>
          <span className="text-[var(--star-1)]">$</span> devpulse analyze <span className="text-[var(--star-2)]">{username}</span>
        </p>
        <ol className="mt-4 space-y-3">
          {ANALYSIS_STAGES.map((key, index) => {
            const state = index < current ? "done" : index === current ? "active" : "pending";
            return (
              <li key={key} className={cn("flex gap-3 transition-opacity duration-500", state === "pending" && "opacity-40")} aria-current={state === "active" ? "step" : undefined}>
                <span className="mt-0.5 grid size-4 shrink-0 place-items-center">
                  {state === "done" && <Check aria-hidden="true" className="size-4 text-[var(--star-1)]" />}
                  {state === "active" && <LoaderCircle aria-hidden="true" className="size-4 animate-spin text-[var(--star-2)]" />}
                  {state === "pending" && <span aria-hidden="true" className="size-1.5 rounded-full bg-[var(--night-muted)]" />}
                </span>
                <div className="min-w-0">
                  <p className={cn(state === "done" && "text-[var(--star-1)]", state === "active" && "text-[var(--night-foreground)]")}>
                    {STAGE_LABELS[key].label}
                    {state === "active" && <span aria-hidden="true" className="caret ml-1" />}
                    <span className="sr-only">{state === "done" ? " (done)" : state === "active" ? " (in progress)" : ""}</span>
                  </p>
                  <p className="font-sans text-xs text-[var(--night-muted)]">{STAGE_LABELS[key].detail}</p>
                </div>
              </li>
            );
          })}
        </ol>
        <p className="mt-5 font-sans text-xs text-[var(--night-muted)]">Usually under a minute. Results are cached for 24 hours.</p>
      </div>
    </div>
  );
}
