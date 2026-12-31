import { ArrowRight, CircleCheck, CircleDashed, CircleDot, ExternalLink } from "lucide-react";
import Link from "next/link";
import { Fragment } from "react";
import { ProofButton } from "@/components/report/proof/proof-context";
import type { Milestone, MilestoneItem } from "@/lib/skill-roadmap";
import { cn } from "@/lib/utils";
import { milestoneAnchor, STATUS_COLORS, STATUS_LABELS } from "./route-line";

const EFFORT_LABELS: Record<Milestone["effort"], string> = { S: "Small: an evening or two", M: "Medium: about a week", L: "Large: a few weeks" };

/** Text with `code` spans. */
export function RichText({ text }: { text: string }) {
  return (
    <>
      {text.split("`").map((part, index) =>
        index % 2 === 1 ? (
          <code key={index} className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]">
            {part}
          </code>
        ) : (
          <Fragment key={index}>{part}</Fragment>
        ),
      )}
    </>
  );
}

function Check({ item, username }: { item: MilestoneItem; username: string }) {
  const shown = item.status === "demonstrated";
  const Icon = shown ? CircleCheck : item.started ? CircleDot : CircleDashed;
  return (
    <li className="flex gap-3" data-testid="milestone-check" data-status={item.status}>
      <Icon aria-hidden="true" className={cn("mt-0.5 size-4 shrink-0", shown ? "text-primary" : item.started ? "text-warning" : "text-subtle-foreground")} />
      <div className="min-w-0 text-sm">
        <p>
          <span className="font-medium">{item.name}</span>
          {item.via !== item.name && <span className="text-subtle-foreground"> via {item.via}</span>}
          {item.importance === "preferred" && <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">nice to have</span>}
          {item.onResume && <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">on your resume</span>}
        </p>
        <p className="mt-0.5 text-muted-foreground">
          <RichText text={item.rule} />
        </p>
        {item.repos.length > 0 && (
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            <span className={shown ? "text-primary" : item.started ? "text-warning" : "text-muted-foreground"}>{shown ? "Found in" : item.started ? "Some code in" : "Mentioned, but not shown in code, in"}</span>
            {item.repos.map((repo) => (
              <a key={repo} href={`https://github.com/${username}/${repo}`} target="_blank" rel="noreferrer" className="font-mono text-muted-foreground underline decoration-border-strong underline-offset-2 hover:text-primary">
                {repo}
              </a>
            ))}
            {shown && <ProofButton target={{ technology: item.via }} />}
          </p>
        )}
      </div>
    </li>
  );
}

export function MilestoneCard({ milestone, index, username }: { milestone: Milestone; index: number; username: string }) {
  return (
    <article
      id={milestoneAnchor(index)}
      className={cn("scroll-mt-24 rounded-xl border bg-card p-5 sm:p-6", milestone.status === "done" ? "border-primary/40" : "border-border")}
      data-testid="milestone"
      data-status={milestone.status}
      data-print-avoid-break
    >
      <header className="flex flex-wrap items-start gap-x-4 gap-y-2">
        <span
          aria-hidden="true"
          className="grid size-9 shrink-0 place-items-center rounded-full border-2 font-mono text-sm font-semibold"
          style={{ borderColor: STATUS_COLORS[milestone.status], background: milestone.status === "done" ? STATUS_COLORS.done : undefined, color: milestone.status === "done" ? "var(--night)" : undefined }}
        >
          {milestone.status === "done" ? "✓" : index + 1}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-lg font-semibold leading-snug">{milestone.title}</h3>
          <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span className="font-medium" style={{ color: milestone.status === "todo" ? undefined : STATUS_COLORS[milestone.status] }}>
              {STATUS_LABELS[milestone.status]}
            </span>
            <span title={EFFORT_LABELS[milestone.effort]}>Effort {milestone.effort}</span>
            {milestone.fitAfter !== null && <span>GitHub fit after: {milestone.fitAfter}%</span>}
            {milestone.where ? (
              <a href={milestone.where.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-foreground hover:underline">
                In {milestone.where.repo}
                <ExternalLink aria-hidden="true" className="size-3" />
              </a>
            ) : (
              <span>New mini-project</span>
            )}
          </p>
        </div>
      </header>

      <div className="mt-5 grid gap-6 lg:grid-cols-2">
        <div>
          <h4 className="text-sm font-semibold">Steps</h4>
          <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm">
            {milestone.steps.map((step) => (
              <li key={step}>
                <RichText text={step} />
              </li>
            ))}
          </ol>
          {milestone.fixes.length > 0 && milestone.status !== "done" && (
            <Link href={`/report/${username.toLowerCase()}#fix-plan`} className="mt-3 inline-flex items-center gap-1 text-sm text-accent underline underline-offset-4" data-testid="milestone-fix-link" data-print-hide>
              Open Fix my profile
              <ArrowRight aria-hidden="true" className="size-3.5" />
            </Link>
          )}
        </div>
        <div>
          <h4 className="text-sm font-semibold">How DevPulse checks it</h4>
          <ul className="mt-2 space-y-3">
            {milestone.items.map((item) => (
              <Check key={item.key} item={item} username={username} />
            ))}
          </ul>
        </div>
      </div>
    </article>
  );
}
