"use client";

import { ArrowLeftRight, FastForward, Link2, RotateCcw, Scale, Swords, Trophy } from "lucide-react";
import Link from "next/link";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { StaticDevCard, TIER_COLORS } from "@/components/card/dev-card";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import type { Constellation } from "@/lib/constellation";
import { prefersReducedMotion } from "@/lib/use-in-view";
import { cn } from "@/lib/utils";
import { START_HP, type VersusResult, versusPath } from "@/lib/versus";
import { HpBar } from "./hp-bar";
import { ROUND_BEATS, RoundCard, RoundRow } from "./round-card";

const INTRO = 1_800;
const ROUND = 2_600;
const FINAL = 1_400;
const ROUNDS_END = INTRO + ROUND * 6;
const TOTAL = ROUNDS_END + FINAL;

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const ease = (value: number) => 1 - (1 - clamp(value)) ** 3;

/**
 * The battle clock, in ms. It starts at the end (server, no JS, reduced
 * motion), and is reset to 0 before the first paint otherwise, so every frame
 * is a pure function of time. Hidden tabs pause it (frame deltas are capped).
 */
function useClock() {
  const [time, setTime] = useState(TOTAL);
  const frame = useRef(0);
  const [animated, setAnimated] = useState(false);

  const play = useCallback(() => {
    cancelAnimationFrame(frame.current);
    let elapsed = 0;
    let last = performance.now();
    const tick = (now: number) => {
      elapsed = Math.min(TOTAL, elapsed + Math.min(50, now - last));
      last = now;
      setTime(elapsed);
      if (elapsed < TOTAL) frame.current = requestAnimationFrame(tick);
    };
    setTime(0);
    frame.current = requestAnimationFrame(tick);
  }, []);

  const skip = useCallback(() => {
    cancelAnimationFrame(frame.current);
    setTime(TOTAL);
  }, []);

  useLayoutEffect(() => {
    if (prefersReducedMotion()) return;
    setAnimated(true);
    play();
    return () => cancelAnimationFrame(frame.current);
  }, [play]);

  return { time, play, skip, animated };
}

export function Arena({ result, skies }: { result: VersusResult; skies: [Constellation, Constellation] }) {
  const { time, play, skip, animated } = useClock();
  const { fighters, rounds, winner } = result;

  const intro = ease(time / INTRO);
  const finished = time >= ROUNDS_END;
  const index = finished ? rounds.length - 1 : Math.max(-1, Math.floor((time - INTRO) / ROUND));
  const p = finished ? 1 : index < 0 ? 0 : clamp((time - INTRO - index * ROUND) / ROUND);
  const current = index >= 0 ? rounds[index] : null;
  const final = ease((time - ROUNDS_END) / FINAL);

  const before: [number, number] = index > 0 ? rounds[index - 1].hp : [START_HP, START_HP];
  const drain = ease((p - ROUND_BEATS.hitStart) / (ROUND_BEATS.hitEnd - ROUND_BEATS.hitStart));
  const hp = (side: 0 | 1) => (current ? before[side] + (current.hp[side] - before[side]) * drain : START_HP);
  const hitPhase = clamp((p - ROUND_BEATS.hitStart) / (ROUND_BEATS.hitEnd - ROUND_BEATS.hitStart));
  const hit = (side: 0 | 1) => (current && !finished && current.damage[side] > 0 ? Math.sin(hitPhase * Math.PI) : 0);
  const played = (i: number) => finished || i < index || (i === index && p >= ROUND_BEATS.verdict);

  const slugs = [fighters[0].slug, fighters[1].slug] as const;
  const path = versusPath(slugs[0], slugs[1]);

  async function copyLink() {
    const url = `${window.location.origin}${path}`;
    try {
      await navigator.clipboard.writeText(url);
      toast("Battle link copied");
    } catch {
      window.prompt("Copy this link", url);
    }
  }

  return (
    <section aria-label={`@${fighters[0].username} versus @${fighters[1].username}`} className="space-y-6" data-testid="arena" data-finished={finished}>
      <div className="grid grid-cols-2 gap-4 sm:gap-10">
        {([0, 1] as const).map((side) => (
          <HpBar key={side} side={side} name={fighters[side].name} username={fighters[side].username} hp={hp(side)} hit={hit(side)} winner={finished && winner === side} />
        ))}
      </div>

      <div className="relative grid grid-cols-2 items-center gap-4 lg:grid-cols-[minmax(0,15rem)_minmax(0,1fr)_minmax(0,15rem)] lg:gap-8">
        {([0, 1] as const).map((side) => {
          const from = side === 0 ? -1 : 1;
          const shake = Math.sin(hitPhase * 40) * 7 * hit(side);
          const won = finished && winner === side;
          const lost = finished && winner !== null && winner !== side;
          return (
            <div
              key={side}
              className={cn("relative mx-auto w-full max-w-[11rem] sm:max-w-[13rem] lg:max-w-none", side === 1 && "lg:order-last")}
              style={{
                opacity: intro,
                transform: `translateX(${(1 - intro) * from * 60 + shake}%) rotate(${(1 - intro) * from * 8}deg) scale(${won ? 1 + final * 0.04 : 1})`,
              }}
            >
              {won && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-6 rounded-[2rem] blur-2xl"
                  style={{
                    background: TIER_COLORS[fighters[side].card.rarity.tier],
                    opacity: 0.35 * final,
                  }}
                />
              )}
              <div className={cn("relative transition-[opacity,filter] duration-700", lost && "opacity-60 grayscale-[60%]")}>
                <StaticDevCard card={fighters[side].card} sky={skies[side]} id={`versus-${side}`} />
              </div>
              <Link href={`/report/${slugs[side]}`} className="mt-2 block text-center font-mono text-xs text-muted-foreground hover:text-primary">
                full report
              </Link>
            </div>
          );
        })}

        <div className="relative col-span-2 min-h-72 lg:order-none lg:col-span-1">
          {!current && <Clash progress={intro} />}
          {current && !finished && <RoundCard round={current} fighters={fighters} p={p} />}
          {finished && <FinalBanner result={result} progress={final} />}
        </div>
      </div>

      <div className="gh-box overflow-hidden">
        <div className="gh-box-header flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
          <span className="truncate font-mono text-xs">@{fighters[0].username}</span>
          <span className="font-mono text-xs text-subtle-foreground">
            {rounds.filter((round, i) => played(i) && round.winner === 0).length} – {rounds.filter((round, i) => played(i) && round.winner === 1).length}
          </span>
          <span className="truncate text-right font-mono text-xs">@{fighters[1].username}</span>
        </div>
        <ol className="divide-y divide-border">
          {rounds.map((round, i) => (
            <RoundRow key={round.id} round={round} fighters={fighters} played={played(i)} />
          ))}
        </ol>
      </div>

      <div className="flex flex-wrap items-center gap-2" data-print-hide>
        {animated && !finished && (
          <Button type="button" variant="outline" size="sm" onClick={skip} data-testid="versus-skip">
            <FastForward aria-hidden="true" className="size-4" />
            Skip to the result
          </Button>
        )}
        {animated && finished && (
          <Button type="button" variant="outline" size="sm" onClick={play} data-testid="versus-replay">
            <RotateCcw aria-hidden="true" className="size-4" />
            Replay
          </Button>
        )}
        <Button type="button" size="sm" onClick={() => void copyLink()}>
          <Link2 aria-hidden="true" className="size-4" />
          Copy battle link
        </Button>
        <Button asChild variant="outline" size="sm">
          <Link href={versusPath(slugs[1], slugs[0])}>
            <ArrowLeftRight aria-hidden="true" className="size-4" />
            Swap sides
          </Link>
        </Button>
        <Button asChild variant="ghost" size="sm">
          <Link href={`/compare?a=${slugs[0]}&b=${slugs[1]}`}>
            <Scale aria-hidden="true" className="size-4" />
            Side by side
          </Link>
        </Button>
      </div>
    </section>
  );
}

/** The opening clash: "VS" slams in and flashes. */
function Clash({ progress }: { progress: number }) {
  const slam = ease((progress - 0.35) / 0.4);
  return (
    <div className="flex h-full min-h-72 flex-col items-center justify-center" aria-hidden="true">
      <div className="relative">
        <div className="absolute inset-0 -m-10 rounded-full bg-primary blur-3xl" style={{ opacity: Math.sin(slam * Math.PI) * 0.45 }} />
        <p
          className="relative font-display text-7xl font-black italic tracking-tighter text-gradient-green sm:text-8xl"
          style={{
            opacity: slam,
            transform: `scale(${3 - slam * 2}) rotate(${(1 - slam) * -12}deg)`,
          }}
        >
          VS
        </p>
      </div>
      <p className="mt-4 flex items-center gap-2 font-mono text-xs uppercase tracking-[0.25em] text-subtle-foreground" style={{ opacity: slam }}>
        <Swords className="size-4" />6 rounds · proof only
      </p>
    </div>
  );
}

function FinalBanner({ result, progress }: { result: VersusResult; progress: number }) {
  const { fighters, winner, tally, summary, tip } = result;
  const champion = winner === null ? null : fighters[winner];
  const color = champion ? TIER_COLORS[champion.card.rarity.tier] : "var(--accent)";
  return (
    <div className="gh-box relative overflow-hidden p-5 text-center sm:p-6" data-testid="versus-final" style={{ opacity: 0.3 + progress * 0.7 }}>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-10 size-[38rem] -translate-x-1/2 -translate-y-1/2 rounded-full"
        style={{
          background: `repeating-conic-gradient(from ${progress * 40}deg, ${color} 0deg 6deg, transparent 6deg 24deg)`,
          opacity: 0.12 * progress,
          maskImage: "radial-gradient(circle, black 0%, transparent 65%)",
          WebkitMaskImage: "radial-gradient(circle, black 0%, transparent 65%)",
        }}
      />
      <div className="relative">
        <span
          className="mx-auto flex size-12 items-center justify-center rounded-full border border-border bg-card"
          style={{
            transform: `scale(${0.6 + ease(progress / 0.5) * 0.4})`,
            color,
          }}
        >
          {champion ? <Trophy aria-hidden="true" className="size-6" /> : <Scale aria-hidden="true" className="size-6" />}
        </span>
        <p className="mt-3 font-mono text-[11px] uppercase tracking-[0.2em] text-subtle-foreground">
          Final · {tally[0]} – {tally[1]}
          {tally[2] > 0 ? ` · ${tally[2]} drawn` : ""}
        </p>
        <h2 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl" data-testid="versus-winner">
          {champion ? `${champion.name} wins` : "It's a draw"}
        </h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{summary}</p>
        {tip && (
          <div className="mx-auto mt-4 max-w-md rounded-lg border border-border bg-card/60 p-3 text-left text-xs">
            <p className="font-semibold">
              Rematch tip for @{fighters[tip.side].username} <span className="font-normal text-subtle-foreground">· weakest round: {tip.round}</span>
            </p>
            <p className="mt-1 text-muted-foreground">
              <span className="text-foreground">{tip.title}.</span> {tip.detail}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
