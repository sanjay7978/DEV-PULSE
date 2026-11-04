"use client";

import { Check, X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ProofButton } from "@/components/report/proof/proof-context";
import { toast } from "@/components/ui/toast";
import {
  ACHIEVEMENT_CATEGORIES,
  type AchievementCategory,
  type AchievementResult,
  type AchievementSummary,
  CATEGORY_LABELS,
  earnedKeys,
  newlyUnlocked,
  type Tier,
  TIER_NAMES,
} from "@/lib/achievements";
import { prefersReducedMotion, useInView } from "@/lib/use-in-view";
import { cn } from "@/lib/utils";
import { Medallion, TIER_HEX } from "./medallion";

type Filter = "all" | AchievementCategory | "locked";
const STEP_MS = 130;

const storageKey = (username: string) => `devpulse:achievements:${username.toLowerCase()}`;

function readSeen(username: string): string[] | null {
  try {
    const raw = localStorage.getItem(storageKey(username));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : null;
  } catch {
    return null;
  }
}

function writeSeen(username: string, keys: string[]) {
  try {
    localStorage.setItem(storageKey(username), JSON.stringify(keys));
  } catch {
    // Storage can be unavailable; the badges still show, they just unlock again next time.
  }
}

/** The tier each badge shows: everything already seen, plus what the unlock sequence has reached. */
function shownTiers(results: AchievementResult[], seen: Set<string>): Record<string, Tier> {
  return Object.fromEntries(
    results.map((result) => {
      let tier: Tier = 0;
      for (let next = 1; next <= result.tier; next++) if (seen.has(`${result.id}:${next}`)) tier = next as Tier;
      return [result.id, tier];
    }),
  );
}

function ProgressRing({ value, max }: { value: number; max: number }) {
  const radius = 42;
  const length = 2 * Math.PI * radius;
  return (
    <svg viewBox="0 0 100 100" className="size-28 shrink-0 -rotate-90" aria-hidden="true">
      <circle cx="50" cy="50" r={radius} fill="none" stroke="var(--border)" strokeWidth="8" />
      <circle
        cx="50"
        cy="50"
        r={radius}
        fill="none"
        stroke="url(#achievements-ring)"
        strokeWidth="8"
        strokeLinecap="round"
        strokeDasharray={length}
        strokeDashoffset={length * (1 - value / Math.max(1, max))}
        className="transition-[stroke-dashoffset] duration-700"
      />
      <defs>
        <linearGradient id="achievements-ring">
          <stop offset="0%" stopColor="#cd7f32" />
          <stop offset="50%" stopColor="#c3cad3" />
          <stop offset="100%" stopColor="#f2c94c" />
        </linearGradient>
      </defs>
    </svg>
  );
}

function Pips({ tier }: { tier: Tier }) {
  return (
    <span className="flex gap-1" aria-hidden="true">
      {([1, 2, 3, 4] as const).map((level) => (
        <span key={level} className="size-1.5 rounded-full" style={{ background: tier >= level ? TIER_HEX[level] : "var(--border-strong)" }} />
      ))}
    </span>
  );
}

function BadgeDetail({ result, owner, onClose }: { result: AchievementResult; owner: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label={`${result.name} achievement`}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === dialog.current) dialog.current.close();
      }}
      className="glass-blur m-0 mx-auto mt-[10vh] max-h-[80vh] w-[min(30rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-border p-0 text-foreground shadow-2xl backdrop:bg-black/55 open:animate-in open:fade-in-0 open:zoom-in-95"
      data-testid="achievement-detail"
    >
      <div className="flex items-start gap-4 p-5">
        <Medallion icon={result.icon} tier={result.tier} size={76} />
        <div className="min-w-0 flex-1">
          <p className="text-xs text-muted-foreground">{CATEGORY_LABELS[result.category]}</p>
          <h3 className="text-xl font-semibold tracking-tight">{result.name}</h3>
          <p className="text-sm font-medium" style={{ color: result.tier > 0 ? TIER_HEX[result.tier] : "var(--muted-foreground)" }}>
            {TIER_NAMES[result.tier]} · {result.display} {result.unit}
          </p>
        </div>
        <button type="button" onClick={() => dialog.current?.close()} aria-label="Close" className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground">
          <X aria-hidden="true" className="size-4" />
        </button>
      </div>
      <div className="space-y-4 border-t border-border px-5 py-4 text-sm">
        <p className="text-muted-foreground">{result.description}</p>
        <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Tiers">
          {([1, 2, 3, 4] as const).map((level) => (
            <li key={level} className={cn("rounded-lg border px-3 py-2", result.tier >= level ? "border-transparent" : "border-dashed border-border")} style={result.tier >= level ? { background: `color-mix(in oklab, ${TIER_HEX[level]} 18%, transparent)` } : undefined}>
              <span className="flex items-center gap-1 text-xs font-semibold" style={{ color: TIER_HEX[level] }}>
                {result.tier >= level && <Check aria-hidden="true" className="size-3" />}
                {TIER_NAMES[level]}
              </span>
              <span className="font-mono text-xs text-muted-foreground">{result.thresholds[level - 1].toLocaleString("en-US")}</span>
            </li>
          ))}
        </ol>
        {result.nextStep && (
          <p className="rounded-lg border border-border bg-muted/40 px-3 py-2" data-testid="achievement-next-step">
            {result.nextStep}
          </p>
        )}
        {result.evidence.length > 0 && (
          <div>
            <p className="text-xs font-medium text-muted-foreground">The evidence</p>
            <ul className="mt-2 space-y-1.5" data-testid="achievement-evidence">
              {result.evidence.map((item) => (
                <li key={item.label} className="flex items-center gap-2">
                  {item.repo ? (
                    <a href={`https://github.com/${owner}/${item.repo}`} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate font-mono text-xs text-accent hover:underline">
                      {item.label}
                    </a>
                  ) : (
                    <span className="min-w-0 flex-1 truncate text-xs">{item.label}</span>
                  )}
                  {item.proof && <ProofButton target={item.proof} />}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </dialog>
  );
}

/**
 * The Achievements tab: a medallion per badge, filters, and a detail dialog
 * with the evidence. The first time a viewer sees a profile's tab, the earned
 * tiers unlock one by one; seen tiers are kept in localStorage, so after a
 * re-analysis only new ones play. Without JavaScript or with reduced motion,
 * the badges simply show their tiers.
 */
export function AchievementsTab({ results, summary, username, Heading }: { results: AchievementResult[]; summary: AchievementSummary; username: string; Heading: "h2" | "h3" }) {
  const ref = useRef<HTMLDivElement>(null);
  const visible = useInView(ref);
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState<string | null>(null);
  // Server render and no-JS: the real tiers. The client may roll them back to "seen" before the tab is shown.
  const [shown, setShown] = useState<Record<string, Tier>>(() => Object.fromEntries(results.map((result) => [result.id, result.tier])));
  const [popping, setPopping] = useState<string | null>(null);
  const queue = useRef<string[]>([]);

  useLayoutEffect(() => {
    if (prefersReducedMotion()) {
      writeSeen(username, earnedKeys(results));
      return;
    }
    const seen = readSeen(username) ?? [];
    queue.current = newlyUnlocked(seen, results);
    if (queue.current.length > 0) setShown(shownTiers(results, new Set(seen)));
  }, [results, username]);

  const finish = useCallback(() => {
    writeSeen(username, earnedKeys(results));
    setPopping(null);
  }, [results, username]);

  // The unlock sequence: one tier at a time, once the tab is on screen.
  useEffect(() => {
    if (!visible || queue.current.length === 0) return;
    const fresh = queue.current;
    queue.current = [];
    // One step per badge, straight to its new tier, in grid order.
    const best = new Map<string, Tier>();
    for (const key of fresh) {
      const [id, tier] = key.split(":");
      best.set(id, Math.max(best.get(id) ?? 0, Number(tier)) as Tier);
    }
    const steps = results.filter((result) => best.has(result.id)).map((result) => [result.id, best.get(result.id)!] as const);
    let index = 0;
    const timer = window.setInterval(() => {
      const step = steps[index];
      if (!step) {
        window.clearInterval(timer);
        finish();
        const top = steps.filter(([, tier]) => tier >= 3).length;
        toast(`${steps.length} badge${steps.length === 1 ? "" : "s"} unlocked${top > 0 ? ` · ${top} Gold or better` : ""}`);
        return;
      }
      const [id, tier] = step;
      setShown((current) => ({ ...current, [id]: tier }));
      setPopping(id);
      index += 1;
    }, STEP_MS);
    return () => window.clearInterval(timer);
  }, [visible, finish, results]);

  const list = useMemo(
    () =>
      results.filter((result) => (filter === "all" ? true : filter === "locked" ? result.tier === 0 : result.category === filter)),
    [results, filter],
  );
  const detail = results.find((result) => result.id === open) ?? null;
  const filters: Array<[Filter, string, number]> = [
    ["all", "All", results.length],
    ...ACHIEVEMENT_CATEGORIES.map((category) => [category, CATEGORY_LABELS[category], results.filter((result) => result.category === category).length] as [Filter, string, number]),
    ["locked", "Locked", results.filter((result) => result.tier === 0).length],
  ];

  return (
    <section ref={ref} aria-labelledby="achievements-heading" className="space-y-6" data-testid="achievements">
      <div className="flex flex-col gap-6 rounded-xl border border-border bg-card p-5 sm:flex-row sm:items-center sm:p-6">
        <div className="relative grid place-items-center">
          <ProgressRing value={summary.points} max={summary.maxPoints} />
          <span className="absolute text-center">
            <span className="block text-2xl font-semibold tabular-nums" data-testid="achievement-points">
              {summary.points}
            </span>
            <span className="block text-[11px] text-muted-foreground">of {summary.maxPoints} pts</span>
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <Heading id="achievements-heading" className="text-2xl font-semibold tracking-tight">
            {summary.level}
          </Heading>
          <p className="mt-1 text-sm text-muted-foreground">
            <span data-testid="achievement-unlocked">{summary.unlocked}</span> of {summary.total} badges unlocked
            {summary.nextLevel ? (
              <>
                {" "}
                · <span className="font-medium text-foreground">{summary.nextLevel.points - summary.points} points</span> to {summary.nextLevel.title}
              </>
            ) : null}
            . Every one is earned from code: forks, tutorials and README keywords never count, and Platinum is meant to be rare.
          </p>
          <ul className="mt-3 flex flex-wrap gap-3 text-sm" aria-label="Tiers earned">
            {(["platinum", "gold", "silver", "bronze"] as const).map((name, index) => {
              const tier = (4 - index) as Tier;
              return (
                <li key={name} className="inline-flex items-center gap-1.5">
                  <span className="size-3 rotate-45 rounded-[2px]" style={{ background: TIER_HEX[tier] }} aria-hidden="true" />
                  <span className="font-semibold tabular-nums">{summary.tiers[name]}</span> {TIER_NAMES[tier]}
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      <div role="group" aria-label="Filter badges" className="flex flex-wrap gap-2" data-print-hide>
        {filters.map(([id, label, count]) => (
          <button
            key={id}
            type="button"
            aria-pressed={filter === id}
            onClick={() => setFilter(id)}
            className={cn(
              "rounded-full border px-3 py-1 text-sm transition-colors",
              filter === id ? "border-foreground bg-foreground text-background" : "border-border text-muted-foreground hover:border-border-strong hover:text-foreground",
            )}
          >
            {label} <span className="font-mono text-xs opacity-70">{count}</span>
          </button>
        ))}
      </div>

      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="achievement-grid">
        {list.map((result) => {
          const tier = shown[result.id] ?? result.tier;
          return (
            <li key={result.id}>
              <button
                type="button"
                onClick={() => setOpen(result.id)}
                className={cn(
                  "group flex h-full w-full flex-col items-center gap-2 rounded-xl border bg-card p-4 text-center transition-[border-color,transform] duration-200 hover:-translate-y-0.5 hover:border-border-strong",
                  tier === 0 ? "border-dashed border-border" : "border-border",
                )}
                data-testid="achievement"
                data-achievement={result.id}
                data-tier={result.tier}
                aria-label={`${result.name}: ${TIER_NAMES[result.tier]}`}
              >
                <Medallion icon={result.icon} tier={tier} popping={popping === result.id} />
                <span className={cn("text-sm font-semibold", tier === 0 && "text-muted-foreground")}>{result.name}</span>
                <span className="flex items-center gap-2 text-xs" style={{ color: tier > 0 ? TIER_HEX[tier] : "var(--subtle-foreground)" }}>
                  <Pips tier={tier} />
                  {TIER_NAMES[tier]}
                </span>
                <span className="mt-auto w-full">
                  <span className="block h-1 overflow-hidden rounded-full bg-muted">
                    <span className="block h-full rounded-full bg-primary" style={{ width: `${result.progress * 100}%` }} />
                  </span>
                  <span className="mt-1 block text-[11px] text-muted-foreground">
                    {result.next === null ? `${result.display} ${result.unit}` : `${result.display} / ${result.nextDisplay} ${result.unit}`}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {detail && <BadgeDetail result={detail} owner={username} onClose={() => setOpen(null)} />}
    </section>
  );
}
