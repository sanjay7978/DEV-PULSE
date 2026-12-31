"use client";

import { useEffect, useState } from "react";
import { diffSnapshots, type ScoreChange } from "@/lib/score-diff";
import { type ChangeReason, changeHeadline, explainChange, shortRepo } from "@/lib/score-explain";
import { type ScoreSnapshot, scoreHistorySchema } from "@/lib/schemas";
import { Card } from "@/components/ui/card";
import { Reveal } from "@/components/ui/reveal";
import { cn } from "@/lib/utils";
import { SectionLabel } from "./hub/shared";

/**
 * The score over time, with what changed at each analysis and why. Changes
 * are explained from the evidence stored with each snapshot
 * (src/lib/score-explain.ts); older snapshots fall back to category totals.
 */

type State = { status: "loading" } | { status: "error" } | { status: "done"; snapshots: ScoreSnapshot[] };

const formatDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { dateStyle: "medium" });
const signed = (value: number) => (value > 0 ? `+${value}` : value < 0 ? `−${Math.abs(value)}` : "±0");

/** Signals whose evidence keys are repo names, so the names can link to GitHub. */
const REPO_SIGNALS = new Set(["readme-coverage", "readme-depth", "live-demo", "license", "metadata", "multi-layer", "substantial-code", "lifespan", "maintenance", "reach", "tests", "ci", "type-safety", "containers"]);

interface Entry {
  snapshot: ScoreSnapshot;
  /** The previous analysis of the same scoring version, if any. */
  previous: ScoreSnapshot | null;
  delta: number | null;
  headline: string;
}

function entriesOf(snapshots: ScoreSnapshot[]): Entry[] {
  return snapshots.map((snapshot, index) => {
    const previous = [...snapshots.slice(0, index)].reverse().find((item) => item.scoringVersion === snapshot.scoringVersion) ?? null;
    if (!previous) {
      const changedRules = index > 0;
      return { snapshot, previous, delta: null, headline: changedRules ? `Scored with new rules (v${snapshot.scoringVersion})` : "First analysis" };
    }
    const explained = explainChange(previous, snapshot);
    const delta = snapshot.score - previous.score;
    return { snapshot, previous, delta, headline: explained ? changeHeadline(explained) : delta === 0 ? "No change in the score" : `${signed(delta)} since the last analysis` };
  });
}

function Chart({ entries, selected, onSelect }: { entries: Entry[]; selected: number; onSelect: (index: number) => void }) {
  const width = 640;
  const height = 150;
  const pad = 18;
  const scores = entries.map((entry) => entry.snapshot.score);
  const min = Math.max(0, Math.min(...scores) - 5);
  const max = Math.min(100, Math.max(...scores) + 5);
  const x = (index: number) => (entries.length === 1 ? width / 2 : pad + (index * (width - pad * 2)) / (entries.length - 1));
  const y = (score: number) => height - pad - ((score - min) / Math.max(1, max - min)) * (height - pad * 2);
  const points = entries.map((entry, index) => `${x(index)},${y(entry.snapshot.score)}`).join(" ");

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="group" aria-label="Score timeline: choose an analysis">
      {[min, Math.round((min + max) / 2), max].map((value) => (
        <g key={value}>
          <line x1={pad} x2={width - pad} y1={y(value)} y2={y(value)} className="stroke-border" strokeDasharray="2 4" />
          <text x={2} y={y(value) + 3} className="fill-subtle-foreground font-mono text-[9px]">
            {value}
          </text>
        </g>
      ))}
      {entries.map((entry, index) =>
        index > 0 && entry.snapshot.scoringVersion !== entries[index - 1].snapshot.scoringVersion ? (
          <line key={`v-${entry.snapshot.analyzedAt}`} x1={(x(index) + x(index - 1)) / 2} x2={(x(index) + x(index - 1)) / 2} y1={4} y2={height - 4} className="stroke-border-strong" strokeDasharray="3 3">
            <title>{`Scoring changed to v${entry.snapshot.scoringVersion}`}</title>
          </line>
        ) : null,
      )}
      {entries.length > 1 && <polyline points={points} fill="none" className="timeline-line stroke-primary" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" pathLength={1} />}
      {entries.map((entry, index) => {
        const active = index === selected;
        return (
          <circle
            key={entry.snapshot.analyzedAt}
            cx={x(index)}
            cy={y(entry.snapshot.score)}
            r={active ? 6 : 4}
            className={cn("cursor-pointer outline-none transition-[r] focus-visible:stroke-ring", active ? "fill-primary stroke-card" : "fill-card stroke-primary")}
            strokeWidth={2}
            tabIndex={0}
            role="button"
            aria-pressed={active}
            aria-label={`${entry.snapshot.score} on ${formatDate(entry.snapshot.analyzedAt)}: ${entry.headline}`}
            data-testid="timeline-point"
            onClick={() => onSelect(index)}
            onFocus={() => onSelect(index)}
            onKeyDown={(event) => {
              if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
                event.preventDefault();
                const next = Math.min(entries.length - 1, Math.max(0, index + (event.key === "ArrowRight" ? 1 : -1)));
                (event.currentTarget.parentNode?.querySelectorAll("circle[role=button]")[next] as SVGElement | undefined)?.focus();
              }
            }}
          >
            <title>{`${entry.snapshot.score} · ${formatDate(entry.snapshot.analyzedAt)}`}</title>
          </circle>
        );
      })}
    </svg>
  );
}

function ReasonList({ reasons, owner }: { reasons: ChangeReason[]; owner: string }) {
  return (
    <ul className="space-y-2.5" aria-label="What changed" data-testid="timeline-reasons">
      {reasons.slice(0, 8).map((reason) => (
        <li key={reason.signalId} className="flex gap-3 text-sm">
          <span className={cn("w-12 shrink-0 text-right font-mono tabular-nums", reason.delta > 0 ? "text-primary" : reason.delta < 0 ? "text-danger" : "text-muted-foreground")}>
            {signed(reason.delta)}
          </span>
          <span className="min-w-0">
            <span className="leading-6 [overflow-wrap:anywhere]">{reason.sentence}</span>
            <span className="block text-xs text-subtle-foreground">
              {reason.label}
              {REPO_SIGNALS.has(reason.signalId) &&
                [...reason.gained, ...reason.lost].slice(0, 3).map((repo) => (
                  <a
                    key={repo}
                    href={`https://github.com/${owner}/${encodeURIComponent(repo)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="ml-2 font-mono underline decoration-border-strong underline-offset-2 hover:text-primary"
                  >
                    {shortRepo(repo)}
                  </a>
                ))}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Category, technology and repo-count lines, for snapshots recorded before evidence was stored. */
function FallbackList({ change, labels }: { change: ScoreChange; labels: Record<string, string> }) {
  const items = [
    ...change.categories.map((category) => ({ text: `${labels[category.id] ?? category.id} ${signed(category.delta)}`, up: category.delta > 0 })),
    ...change.technologiesGained.map((name) => ({ text: `+ ${name} (code-backed)`, up: true })),
    ...change.technologiesLost.map((name) => ({ text: `− ${name}`, up: false })),
    ...(change.originalReposDelta !== 0
      ? [{ text: `${signed(change.originalReposDelta)} original repo${Math.abs(change.originalReposDelta) === 1 ? "" : "s"}`, up: change.originalReposDelta > 0 }]
      : []),
  ];
  if (items.length === 0) return <p className="text-sm text-muted-foreground">No changes in the scored evidence.</p>;
  return (
    <ul className="space-y-1 text-sm" aria-label="What changed" data-testid="timeline-fallback">
      {items.slice(0, 8).map((item) => (
        <li key={item.text} className={cn("font-mono", item.up ? "text-primary" : "text-danger")}>
          {item.text}
        </li>
      ))}
    </ul>
  );
}

function Detail({ entry, owner, labels }: { entry: Entry; owner: string; labels: Record<string, string> }) {
  const { snapshot, previous } = entry;
  if (!previous) {
    return (
      <p className="text-sm text-muted-foreground">
        {entry.headline} on {formatDate(snapshot.analyzedAt)}, scored {snapshot.score}. Commit a change from Fix my profile, then re-check to see what
        moved.
      </p>
    );
  }
  const explained = explainChange(previous, snapshot);
  const fallback = explained ? null : diffSnapshots(previous, snapshot);
  return (
    <div>
      <p className="mb-3 text-xs text-muted-foreground">
        {formatDate(previous.analyzedAt)} → {formatDate(snapshot.analyzedAt)}: score {previous.score} → {snapshot.score}
      </p>
      {explained ? (
        explained.reasons.length > 0 ? (
          <>
            <ReasonList reasons={explained.reasons} owner={owner} />
            {Math.abs(explained.signalTotal - explained.scoreDelta) >= 0.5 && (
              <p className="mt-3 text-[11px] text-subtle-foreground">Signal points are decimals and each category rounds to a whole number, so they don&apos;t add up exactly.</p>
            )}
          </>
        ) : (
          <p className="text-sm text-muted-foreground">No changes in the scored evidence.</p>
        )
      ) : fallback ? (
        <>
          <FallbackList change={fallback} labels={labels} />
          <p className="mt-3 text-[11px] text-subtle-foreground">This analysis is older than the timeline, so only totals can be compared.</p>
        </>
      ) : null}
    </div>
  );
}

/**
 * The Overview's "Score timeline" card. It has nothing to say until there are
 * two analyses to compare, so until then the card isn't there at all.
 */
export function ScoreTimeline({ username, analyzedAt, categoryLabels, Section }: { username: string; analyzedAt: string; categoryLabels: Record<string, string>; Section: "h2" | "h3" }) {
  const [state, setState] = useState<State>({ status: "loading" });
  const [selected, setSelected] = useState<number | null>(null);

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

  if (state.status !== "done" || state.snapshots.length < 2) return null;

  const entries = entriesOf(state.snapshots);
  const current = selected ?? entries.length - 1;
  const latest = entries.at(-1)!;
  const sameVersion = state.snapshots.filter((snapshot) => snapshot.scoringVersion === latest.snapshot.scoringVersion);
  const first = sameVersion[0];
  const sinceFirst = latest.snapshot.score - first.score;

  return (
    <Reveal>
      <Card id="score-timeline" className="scroll-mt-24 p-6 sm:p-8" data-print-avoid-break data-testid="score-timeline-section">
        <SectionLabel as={Section} index="04">
          Score timeline
        </SectionLabel>
        <div data-testid="score-timeline">
          <p className="text-lg font-medium" data-testid="score-timeline-headline">
            {sameVersion.length < 2
              ? `First analysis on ${formatDate(first.analyzedAt)}`
              : sinceFirst === 0
                ? `No change since ${formatDate(first.analyzedAt)}`
                : `${sinceFirst > 0 ? "Up" : "Down"} ${Math.abs(sinceFirst)} since ${formatDate(first.analyzedAt)}`}
          </p>
          {latest.previous && (
            <p className="mt-1 text-sm text-muted-foreground" data-testid="score-timeline-because">
              Latest: {latest.headline}
            </p>
          )}

          <div className="mt-5 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_24rem]">
            <div>
              <Chart entries={entries} selected={current} onSelect={setSelected} />
              {state.snapshots.some((snapshot) => snapshot.scoringVersion !== latest.snapshot.scoringVersion) && (
                <p className="mt-2 text-[11px] text-subtle-foreground">Dashed line: the scoring rules changed, so earlier scores aren&apos;t directly comparable.</p>
              )}
              {entries.length > 1 && (
                <ol className="mt-4 divide-y divide-border rounded-lg border border-border" aria-label="Analyses, newest first">
                  {[...entries.keys()]
                    .reverse()
                    .slice(0, 8)
                    .map((index) => {
                      const entry = entries[index];
                      const active = index === current;
                      return (
                        <li key={entry.snapshot.analyzedAt}>
                          <button
                            type="button"
                            onClick={() => setSelected(index)}
                            aria-pressed={active}
                            className={cn("flex w-full items-baseline gap-3 px-3 py-2 text-left text-sm hover:bg-muted", active && "bg-primary-soft")}
                            data-testid="timeline-entry"
                          >
                            <span className="w-24 shrink-0 text-xs text-muted-foreground">{formatDate(entry.snapshot.analyzedAt)}</span>
                            <span className="w-8 shrink-0 font-mono tabular-nums">{entry.snapshot.score}</span>
                            <span className={cn("w-10 shrink-0 font-mono text-xs tabular-nums", (entry.delta ?? 0) > 0 ? "text-primary" : (entry.delta ?? 0) < 0 ? "text-danger" : "text-subtle-foreground")}>
                              {entry.delta === null ? "" : signed(entry.delta)}
                            </span>
                            <span className="min-w-0 truncate text-muted-foreground">{entry.headline}</span>
                          </button>
                        </li>
                      );
                    })}
                </ol>
              )}
            </div>
            <div className="lg:border-l lg:border-border lg:pl-8" aria-live="polite" data-testid="timeline-detail">
              <p className="mb-2 text-sm font-semibold">What changed</p>
              <Detail entry={entries[current]} owner={username} labels={categoryLabels} />
            </div>
          </div>
        </div>
      </Card>
    </Reveal>
  );
}
