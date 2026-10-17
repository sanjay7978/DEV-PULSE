"use client";

import { useEffect, useState } from "react";
import { changeSinceFirst, changeSincePrevious, type ScoreChange } from "@/lib/score-diff";
import { type ScoreSnapshot, scoreHistorySchema } from "@/lib/schemas";
import { cn } from "@/lib/utils";

type State = { status: "loading" } | { status: "error" } | { status: "done"; snapshots: ScoreSnapshot[] };

const formatDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { dateStyle: "medium" });
const signed = (value: number) => (value > 0 ? `+${value}` : `${value}`);

function Sparkline({ snapshots }: { snapshots: ScoreSnapshot[] }) {
  const width = 260;
  const height = 72;
  const pad = 8;
  const scores = snapshots.map((snapshot) => snapshot.score);
  const min = Math.max(0, Math.min(...scores) - 5);
  const max = Math.min(100, Math.max(...scores) + 5);
  const x = (index: number) => (snapshots.length === 1 ? width / 2 : pad + (index * (width - pad * 2)) / (snapshots.length - 1));
  const y = (score: number) => height - pad - ((score - min) / Math.max(1, max - min)) * (height - pad * 2);
  const points = snapshots.map((snapshot, index) => `${x(index)},${y(snapshot.score)}`).join(" ");
  const label = `Score history: ${snapshots.map((snapshot) => `${snapshot.score} on ${formatDate(snapshot.analyzedAt)}`).join(", ")}`;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full max-w-[260px]" role="img" aria-label={label}>
      {snapshots.map((snapshot, index) =>
        index > 0 && snapshot.scoringVersion !== snapshots[index - 1].scoringVersion ? (
          <line key={`v-${snapshot.analyzedAt}`} x1={(x(index) + x(index - 1)) / 2} x2={(x(index) + x(index - 1)) / 2} y1={2} y2={height - 2} className="stroke-border-strong" strokeDasharray="3 3">
            <title>{`Scoring changed to v${snapshot.scoringVersion}`}</title>
          </line>
        ) : null,
      )}
      {snapshots.length > 1 && <polyline points={points} fill="none" className="stroke-primary" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}
      {snapshots.map((snapshot, index) => (
        <circle
          key={snapshot.analyzedAt}
          cx={x(index)}
          cy={y(snapshot.score)}
          r={index === snapshots.length - 1 ? 4 : 2.5}
          className={index === snapshots.length - 1 ? "fill-primary" : "fill-card stroke-primary"}
          strokeWidth={1.5}
        >
          <title>{`${snapshot.score} · ${formatDate(snapshot.analyzedAt)} · v${snapshot.scoringVersion}`}</title>
        </circle>
      ))}
    </svg>
  );
}

function ChangeList({ change, labels }: { change: ScoreChange; labels: Record<string, string> }) {
  const items: { text: string; tone: "up" | "down" | "neutral" }[] = [
    ...change.categories.map((category) => ({ text: `${labels[category.id] ?? category.id} ${signed(category.delta)}`, tone: category.delta > 0 ? ("up" as const) : ("down" as const) })),
    ...change.technologiesGained.map((name) => ({ text: `+ ${name} (code-backed)`, tone: "up" as const })),
    ...change.technologiesLost.map((name) => ({ text: `− ${name}`, tone: "down" as const })),
    ...(change.originalReposDelta !== 0
      ? [{ text: `${signed(change.originalReposDelta)} original repo${Math.abs(change.originalReposDelta) === 1 ? "" : "s"}`, tone: change.originalReposDelta > 0 ? ("up" as const) : ("down" as const) }]
      : []),
  ];
  if (items.length === 0) return <p className="mt-2 text-xs text-muted-foreground">No changes in the scored evidence.</p>;
  return (
    <ul className="mt-2 space-y-1 text-xs" aria-label="What changed">
      {items.slice(0, 8).map((item) => (
        <li key={item.text} className={cn("font-mono", item.tone === "up" ? "text-primary" : item.tone === "down" ? "text-danger" : "text-muted-foreground")}>
          {item.text}
        </li>
      ))}
    </ul>
  );
}

/** Score over time for a profile, with what changed since the previous analysis. */
export function ScoreHistory({ username, analyzedAt, categoryLabels }: { username: string; analyzedAt: string; categoryLabels: Record<string, string> }) {
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    // The analysis timestamp busts the edge cache right after a fresh analysis.
    fetch(`/api/score-history/${encodeURIComponent(username.toLowerCase())}?v=${encodeURIComponent(analyzedAt)}`)
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
      .then((data: unknown) => {
        const parsed = scoreHistorySchema.safeParse(data);
        if (!cancelled) setState(parsed.success ? { status: "done", snapshots: parsed.data.snapshots } : { status: "error" });
      })
      .catch(() => !cancelled && setState({ status: "error" }));
    return () => {
      cancelled = true;
    };
  }, [username, analyzedAt]);

  if (state.status === "loading") return <div className="h-40 animate-pulse rounded-lg bg-muted" aria-hidden="true" />;
  if (state.status === "error" || state.snapshots.length === 0) {
    return <p className="text-sm text-muted-foreground">Score history isn&apos;t available right now.</p>;
  }

  const { snapshots } = state;
  const sinceFirst = changeSinceFirst(snapshots);
  const sincePrevious = changeSincePrevious(snapshots);
  const first = snapshots[0];

  return (
    <div data-testid="score-history">
      <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-subtle-foreground">Score over time</p>
      <p className="mt-2 text-lg font-medium" data-testid="score-history-headline">
        {sinceFirst
          ? sinceFirst.scoreDelta === 0
            ? `No change since ${formatDate(sinceFirst.previous.analyzedAt)}`
            : `${sinceFirst.scoreDelta > 0 ? "Up" : "Down"} ${Math.abs(sinceFirst.scoreDelta)} since ${formatDate(sinceFirst.previous.analyzedAt)}`
          : `First analysis on ${formatDate(first.analyzedAt)}`}
      </p>
      <div className="mt-3">
        <Sparkline snapshots={snapshots} />
      </div>
      {sincePrevious ? (
        <div className="mt-3">
          <p className="text-xs text-muted-foreground">Since {formatDate(sincePrevious.previous.analyzedAt)}:</p>
          <ChangeList change={sincePrevious} labels={categoryLabels} />
        </div>
      ) : (
        <p className="mt-3 text-xs text-muted-foreground">Re-analyze after shipping changes to see progress here.</p>
      )}
      {snapshots.some((snapshot) => snapshot.scoringVersion !== snapshots.at(-1)!.scoringVersion) && (
        <p className="mt-3 text-[11px] text-subtle-foreground">Dashed line: the scoring rules changed, so earlier scores aren&apos;t directly comparable.</p>
      )}
    </div>
  );
}
