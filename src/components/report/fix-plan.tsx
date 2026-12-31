"use client";

import { Check, Copy, ExternalLink, RefreshCw } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { AnalyzeError, requestAnalysis } from "@/lib/analyze-client";
import { fixDetail, fixKindLabel, fixLink, fixPlanNote, fixPlanSummary, fixSignalText, fixTitle, type FixStepDto } from "@/lib/fix-plan";
import type { AnalysisStage, FixPlanDto } from "@/lib/schemas";

const STAGE_LABELS: Record<AnalysisStage, string> = {
  fetching: "Reading GitHub…",
  detecting: "Detecting technologies…",
  scoring: "Scoring…",
  insights: "Writing insights…",
};

const stepKey = (step: FixStepDto) => `${step.repo}:${step.kind}`;

function CopyFile({ step }: { step: FixStepDto }) {
  const [copied, setCopied] = useState(false);
  if (!step.file) return null;
  const { content, path } = step.file;
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      onClick={() => {
        void navigator.clipboard?.writeText(content).then(() => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1500);
        });
      }}
      aria-label={`${copied ? "Copied" : step.file.mode === "create" ? "Copy file" : "Copy sections"}: ${path}`}
    >
      {copied ? <Check aria-hidden="true" className="size-3.5 text-primary" /> : <Copy aria-hidden="true" className="size-3.5" />}
      {copied ? "Copied" : step.file.mode === "create" ? "Copy file" : "Copy sections"}
    </Button>
  );
}

/**
 * "Fix my profile": the engine's few smallest changes with the biggest real
 * gains, each one a click away on GitHub. Gains are exact (the engine re-ran
 * with each change), not upper bounds.
 */
export function FixPlan({
  plan,
  username,
  headingLevel: Sub,
  recheck,
}: {
  plan: FixPlanDto;
  username: string;
  headingLevel: "h3" | "h4";
  /** Offer "Re-check GitHub"; needs a signed-in viewer. */
  recheck: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [stage, setStage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Steps before a re-check, to say which ones the engine now sees as done.
  const before = useRef<FixStepDto[] | null>(null);

  useEffect(() => {
    if (!before.current) return;
    const now = new Set(plan.steps.map(stepKey));
    const done = before.current.filter((step) => !now.has(stepKey(step)));
    before.current = null;
    toast(done.length > 0 ? `Done: ${done.map(fixTitle).join(", ")}` : "Checked GitHub: none of these changes show up yet");
  }, [plan]);

  async function runRecheck() {
    setError(null);
    setStage(STAGE_LABELS.fetching);
    try {
      const result = await requestAnalysis(username, (next) => setStage(STAGE_LABELS[next]), { refresh: true });
      if (result.meta.cached) {
        toast("This report is only a few minutes old, so there's nothing new to read yet. Push your change, then re-check in a few minutes.");
        return;
      }
      before.current = plan.steps;
      const reportPath = `/report/${username.toLowerCase()}`;
      if (pathname?.toLowerCase() === reportPath) router.refresh();
      else router.push(`${reportPath}#overview`);
    } catch (caught) {
      setError(caught instanceof AnalyzeError ? caught.message : "Couldn't re-check GitHub. Please try again.");
    } finally {
      setStage(null);
    }
  }

  if (plan.steps.length === 0) {
    return (
      <p className="text-sm text-muted-foreground" data-testid="fix-plan-empty">
        No small change to a repo pushed in the last year would add at least half a point. The next points come from bigger work: new projects, more
        weeks of activity, or more of the stack in real code.
      </p>
    );
  }

  return (
    <div data-testid="fix-plan">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-muted-foreground">
          <span className="font-semibold text-foreground tabular-nums" data-testid="fix-plan-summary">
            {fixPlanSummary(plan)}
          </span>
          . {fixPlanNote(plan)}
        </p>
        {recheck && (
          <Button type="button" variant="outline" size="sm" onClick={() => void runRecheck()} disabled={stage !== null} data-print-hide>
            <RefreshCw aria-hidden="true" className={stage ? "size-3.5 animate-spin" : "size-3.5"} />
            {stage ?? "Re-check GitHub"}
          </Button>
        )}
      </div>
      {error && (
        <p role="alert" className="mb-4 text-sm text-danger">
          {error}
        </p>
      )}

      <ol className="divide-y divide-border rounded-lg border border-border">
        {plan.steps.map((step, index) => {
          const link = fixLink(step);
          return (
            <li key={stepKey(step)} className="flex gap-4 p-4" data-testid="fix-step">
              <span
                aria-hidden="true"
                className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full border border-border text-xs font-medium tabular-nums text-muted-foreground"
              >
                {index + 1}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <Sub className="text-sm font-semibold">{fixTitle(step)}</Sub>
                  <span className="font-mono text-sm font-semibold tabular-nums text-primary" aria-label={`${step.gain} points`} data-testid="fix-gain">
                    +{step.gain}
                  </span>
                </div>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">{fixDetail(step)}</p>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <Badge variant="outline">{fixKindLabel(step.kind)}</Badge>
                  <Badge variant="outline">~{step.effortMinutes} min</Badge>
                  {step.file && <Badge variant="outline" className="font-mono">{step.file.path}</Badge>}
                  {fixSignalText(step).map((text) => (
                    <Badge key={text} variant="accent">
                      {text}
                    </Badge>
                  ))}
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2" data-print-hide>
                  <a href={link.href} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline", size: "sm" })} data-testid="fix-link">
                    {link.label}
                    <ExternalLink aria-hidden="true" className="size-3.5" />
                    <span className="sr-only">(opens GitHub)</span>
                  </a>
                  <CopyFile step={step} />
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
