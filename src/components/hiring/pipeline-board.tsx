"use client";

import { GitBranch, Sparkles } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { AnalyzeError, requestAnalysis } from "@/lib/analyze-client";
import { errorMessage, hireRequest } from "@/lib/hire-client";
import { type Columns, moveCard, STAGE_LABELS, STAGES, type Stage, stageOf, toColumns } from "@/lib/pipeline";
import type { ReportSummary } from "@/lib/shortlist";
import { cn } from "@/lib/utils";

export interface CardData {
  applicationId: string;
  candidateId: string;
  name: string;
  githubUsername: string | null;
  college: string | null;
  graduationYear: number | null;
  stage: Stage;
  position: number;
  rejectionReason: string | null;
  avatarUrl: string | null;
  summary: ReportSummary | null;
}

interface Props {
  slug: string;
  cards: CardData[];
  hasRequirements: boolean;
  /** Label of the job's score weighting, or null for General. */
  roleLabel: string | null;
}

const ANALYZE_CONCURRENCY = 2;

function columnsFrom(cards: CardData[]): Columns {
  return toColumns(cards.map((card) => ({ id: card.applicationId, stage: card.stage, position: card.position })));
}

export function PipelineBoard({ slug, cards, hasRequirements, roleLabel }: Props) {
  const router = useRouter();
  const [columns, setColumns] = useState<Columns>(() => columnsFrom(cards));
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ stage: Stage; index: number } | null>(null);
  const [analyzing, setAnalyzing] = useState<{ done: number; total: number; failed: number } | null>(null);
  const columnRefs = useRef<Partial<Record<Stage, HTMLDivElement | null>>>({});

  // Server data wins after a refresh (another teammate may have moved cards too).
  useEffect(() => setColumns(columnsFrom(cards)), [cards]);

  const byId = useMemo(() => new Map(cards.map((card) => [card.applicationId, card])), [cards]);
  const unanalyzed = cards.filter((card) => card.githubUsername && !card.summary);

  async function move(id: string, stage: Stage, index: number) {
    const from = stageOf(columns, id);
    if (!from) return;
    let rejectionReason: string | undefined;
    if (stage === "rejected" && from !== "rejected") {
      const answer = window.prompt("Reason for rejecting (optional, visible to your team):", "");
      if (answer === null) return;
      rejectionReason = answer;
    }
    const before = columns;
    const next = moveCard(columns, id, stage, index);
    if (next === columns) return;
    setColumns(next);
    setError(null);
    try {
      await hireRequest(`/api/workspaces/${slug}/applications/${id}`, {
        method: "PATCH",
        body: { stage, index: next[stage].indexOf(id), ...(rejectionReason !== undefined ? { rejectionReason } : {}) },
      });
      if (from !== stage) router.refresh();
    } catch (caught) {
      setColumns(before);
      setError(errorMessage(caught));
    }
  }

  function indexFromPointer(stage: Stage, clientY: number): number {
    const column = columnRefs.current[stage];
    if (!column) return columns[stage].length;
    const cardsInColumn = [...column.querySelectorAll<HTMLElement>("[data-card-id]")].filter((element) => element.dataset.cardId !== dragging);
    const index = cardsInColumn.findIndex((element) => {
      const box = element.getBoundingClientRect();
      return clientY < box.top + box.height / 2;
    });
    return index === -1 ? cardsInColumn.length : index;
  }

  async function analyzeAll() {
    const queue = unanalyzed.map((card) => card.githubUsername!).filter((name, i, all) => all.indexOf(name) === i);
    let done = 0;
    let failed = 0;
    let stop = false;
    setAnalyzing({ done, total: queue.length, failed });
    setError(null);
    const worker = async () => {
      while (queue.length > 0 && !stop) {
        const username = queue.shift()!;
        try {
          await requestAnalysis(username, undefined, { insights: "rules" });
        } catch (caught) {
          failed += 1;
          if (caught instanceof AnalyzeError && caught.code === "RATE_LIMITED") {
            stop = true;
            setError(caught.message);
          }
        }
        done += 1;
        setAnalyzing({ done, total: done + queue.length, failed });
      }
    };
    await Promise.all(Array.from({ length: ANALYZE_CONCURRENCY }, worker));
    setAnalyzing(null);
    router.refresh();
  }

  return (
    <div className="space-y-4">
      {unanalyzed.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-muted/50 px-4 py-3 text-sm">
          <Sparkles aria-hidden="true" className="size-4 text-primary" />
          <span className="flex-1">
            {unanalyzed.length} {unanalyzed.length === 1 ? "candidate has" : "candidates have"} a GitHub profile that hasn&apos;t been analyzed yet.
          </span>
          <Button size="sm" onClick={analyzeAll} disabled={analyzing !== null}>
            {analyzing ? `Analyzing ${analyzing.done}/${analyzing.total}…` : `Analyze ${unanalyzed.length} GitHub ${unanalyzed.length === 1 ? "profile" : "profiles"}`}
          </Button>
          <span className="w-full text-xs text-muted-foreground">Uses no AI quota. Profiles analyzed in the last day are instant; new ones count toward your hourly analysis limit.</span>
        </div>
      )}
      {error && <Alert>{error}</Alert>}

      <div className="-mx-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0" data-testid="pipeline-board">
        <div className="flex min-w-max gap-3">
          {STAGES.map((stage) => {
            const ids = columns[stage];
            const isTarget = dropTarget?.stage === stage;
            return (
              <section
                key={stage}
                aria-label={`${STAGE_LABELS[stage]}, ${ids.length} ${ids.length === 1 ? "candidate" : "candidates"}`}
                data-stage={stage}
                className={cn("flex w-64 shrink-0 flex-col rounded-xl border bg-muted/40 transition-colors", isTarget ? "border-primary" : "border-border")}
                onDragOver={(event) => {
                  if (!dragging) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "move";
                  const index = indexFromPointer(stage, event.clientY);
                  if (dropTarget?.stage !== stage || dropTarget.index !== index) setDropTarget({ stage, index });
                }}
                onDragLeave={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropTarget(null);
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  const id = event.dataTransfer.getData("text/plain") || dragging;
                  const index = indexFromPointer(stage, event.clientY);
                  setDragging(null);
                  setDropTarget(null);
                  if (id) void move(id, stage, index);
                }}
              >
                <header className="flex items-center justify-between px-3 pb-2 pt-3">
                  <h3 className="text-sm font-medium">{STAGE_LABELS[stage]}</h3>
                  <span className="rounded-full bg-card px-2 py-0.5 font-mono text-xs text-muted-foreground">{ids.length}</span>
                </header>
                <div ref={(element) => void (columnRefs.current[stage] = element)} className="flex min-h-24 flex-1 flex-col gap-2 px-2 pb-2">
                  {ids.map((id, index) => {
                    const card = byId.get(id);
                    if (!card) return null;
                    return (
                      <div key={id}>
                        {isTarget && dropTarget.index === index && <div aria-hidden="true" className="mb-2 h-1 rounded-full bg-primary" />}
                        <Card card={card} slug={slug} stage={stage} dragging={dragging === id} hasRequirements={hasRequirements} roleLabel={roleLabel} onDragStart={() => setDragging(id)} onDragEnd={() => { setDragging(null); setDropTarget(null); }} onMove={(next) => void move(id, next, columns[next].length)} />
                      </div>
                    );
                  })}
                  {isTarget && dropTarget.index >= ids.filter((id) => id !== dragging).length && <div aria-hidden="true" className="h-1 rounded-full bg-primary" />}
                  {ids.length === 0 && !isTarget && <p className="px-1 py-4 text-center text-xs text-subtle-foreground">Drop candidates here</p>}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function Card({
  card,
  slug,
  stage,
  dragging,
  hasRequirements,
  roleLabel,
  onDragStart,
  onDragEnd,
  onMove,
}: {
  card: CardData;
  slug: string;
  stage: Stage;
  dragging: boolean;
  hasRequirements: boolean;
  roleLabel: string | null;
  onDragStart: () => void;
  onDragEnd: () => void;
  onMove: (stage: Stage) => void;
}) {
  const { summary } = card;
  const details = [card.college, card.graduationYear ? `'${String(card.graduationYear).slice(2)}` : null].filter(Boolean).join(" · ");
  return (
    <article
      data-card-id={card.applicationId}
      data-testid="pipeline-card"
      draggable
      onDragStart={(event) => {
        event.dataTransfer.setData("text/plain", card.applicationId);
        event.dataTransfer.effectAllowed = "move";
        onDragStart();
      }}
      onDragEnd={onDragEnd}
      className={cn("cursor-grab rounded-lg border border-border bg-card p-3 shadow-sm active:cursor-grabbing", dragging && "opacity-40")}
    >
      <div className="flex items-start gap-2.5">
        {card.avatarUrl ? (
          <Image src={card.avatarUrl} alt="" width={32} height={32} className="size-8 shrink-0 rounded-md border border-border bg-muted object-cover" />
        ) : (
          <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-md bg-muted text-xs font-medium">
            {card.name.slice(0, 1).toUpperCase()}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <Link href={`/w/${slug}/candidates/${card.candidateId}`} className="block truncate text-sm font-medium hover:underline" draggable={false}>
            {card.name}
          </Link>
          <p className="truncate text-xs text-muted-foreground">{details || (card.githubUsername ? `@${card.githubUsername}` : "No details yet")}</p>
        </div>
      </div>

      {summary ? (
        <div className="mt-2.5 space-y-1.5">
          <div className="flex flex-wrap gap-1.5 text-xs">
            <span className="rounded-md bg-muted px-1.5 py-0.5 font-mono" title={roleLabel ? `${roleLabel}-weighted score` : "Developer score"}>
              {roleLabel ? summary.roleScore : summary.score}
              <span className="text-muted-foreground">/100</span>
            </span>
            {hasRequirements && summary.fit && summary.fit.fitScore !== null && (
              <span className="rounded-md bg-primary-soft px-1.5 py-0.5 font-mono text-primary" data-testid="card-fit">
                Fit {summary.fit.fitScore} · {summary.fit.demonstrated}/{summary.fit.assessable}
              </span>
            )}
          </div>
          {summary.technologies.length > 0 && <p className="truncate text-xs text-muted-foreground">{summary.technologies.join(" · ")}</p>}
        </div>
      ) : (
        <p className="mt-2.5 inline-flex items-center gap-1 text-xs text-subtle-foreground">
          <GitBranch aria-hidden="true" className="size-3" />
          {card.githubUsername ? "GitHub not analyzed yet" : "No GitHub added"}
        </p>
      )}

      {stage === "rejected" && card.rejectionReason && <p className="mt-2 line-clamp-2 text-xs text-muted-foreground">Reason: {card.rejectionReason}</p>}

      <label className="sr-only" htmlFor={`move-${card.applicationId}`}>
        Move {card.name} to
      </label>
      <select
        id={`move-${card.applicationId}`}
        value={stage}
        onChange={(event) => onMove(event.target.value as Stage)}
        className="mt-2.5 h-8 w-full rounded-md border border-input bg-card px-2 text-xs outline-none focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-ring"
      >
        {STAGES.map((option) => (
          <option key={option} value={option}>
            {option === stage ? `In ${STAGE_LABELS[option]}` : `Move to ${STAGE_LABELS[option]}`}
          </option>
        ))}
      </select>
    </article>
  );
}
