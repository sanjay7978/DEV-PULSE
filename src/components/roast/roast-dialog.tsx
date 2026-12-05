"use client";

import { ArrowRight, Copy, RefreshCw, Share2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useOpenedOnce } from "@/components/ui/use-opened-once";
import { OPEN_TAB_EVENT } from "@/components/report/hub/report-tabs";
import { ProofButton } from "@/components/report/proof/proof-context";
import { useReducedMotion } from "@/components/motion/use-reduced-motion";
import { toast } from "@/components/ui/toast";
import { useProgress } from "@/components/ui/use-progress";
import { OPEN_ROAST_EVENT, pickLine, roastPath, type RoastLine, type RoastMode } from "@/lib/roast";
import { cn } from "@/lib/utils";
import { MODE_STYLE } from "./quote-card";

const BURST = 14;

/**
 * Roast or toast: a playful line about the profile, typed in, with the
 * receipts underneath. Lines come from the server (pure rules over the
 * report); this only picks one, animates it and shares it.
 */
export function RoastDialog({ username, lines, shareable }: { username: string; lines: Record<RoastMode, RoastLine[]>; shareable: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<RoastMode>("roast");
  const [index, setIndex] = useState<Record<RoastMode, number>>({ roast: 0, toast: 0 });
  const [round, setRound] = useState(0);
  const [opened, markOpened] = useOpenedOnce();
  const list = lines[mode];
  const line = pickLine(list, index[mode]);
  const position = ((index[mode] % list.length) + list.length) % list.length;

  const show = useCallback((event: Event) => {
    const requested = (event as CustomEvent<{ mode?: RoastMode }>).detail?.mode;
    if (requested) setMode(requested);
    setRound((value) => value + 1);
    markOpened();
    if (!dialog.current?.open) dialog.current?.showModal();
  }, [markOpened]);

  useEffect(() => {
    window.addEventListener(OPEN_ROAST_EVENT, show);
    return () => window.removeEventListener(OPEN_ROAST_EVENT, show);
  }, [show]);

  function next() {
    setIndex((value) => ({ ...value, [mode]: value[mode] + 1 }));
    setRound((value) => value + 1);
  }

  function flip(to: RoastMode = mode === "roast" ? "toast" : "roast") {
    if (to === mode) return;
    setMode(to);
    setRound((value) => value + 1);
  }

  const shareUrl = () => new URL(roastPath(username, mode, position + 1), window.location.origin).toString();

  async function copy() {
    const text = shareable ? `“${line.text}” ${shareUrl()}` : `“${line.text}”`;
    try {
      await navigator.clipboard.writeText(text);
      toast("Copied");
    } catch {
      toast("Couldn't copy here");
    }
  }

  async function share() {
    if (!shareable) {
      toast("Analyze your own profile to get a share link");
      return;
    }
    const url = shareUrl();
    try {
      if (navigator.share) await navigator.share({ title: `${MODE_STYLE[mode].label} for @${username}`, text: line.text, url });
      else {
        await navigator.clipboard.writeText(url);
        toast("Link copied");
      }
    } catch {
      // Cancelled.
    }
  }

  function openTab() {
    dialog.current?.close();
    window.dispatchEvent(new CustomEvent(OPEN_TAB_EVENT, { detail: line.tab }));
    document.getElementById("report-name")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const { tint, Icon } = MODE_STYLE[mode];

  return (
    <dialog
      ref={dialog}
      aria-labelledby="roast-title"
      onClick={(event) => {
        if (event.target === dialog.current) dialog.current?.close();
      }}
      className="glass-blur m-0 mx-auto mt-[6vh] max-h-[90vh] w-[min(44rem,calc(100vw-1.5rem))] overflow-y-auto rounded-2xl border border-border p-0 text-foreground shadow-2xl backdrop:bg-black/60 dialog-in"
      data-testid="roast-dialog"
      data-mode={mode}
      data-print-hide
    >
      {opened && (
      <>
      <div className="relative overflow-hidden bg-night px-5 pb-6 pt-4 text-night-foreground sm:px-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-40 left-1/2 size-[36rem] -translate-x-1/2 rounded-full opacity-30 blur-3xl transition-[background] duration-500"
          style={{ background: `radial-gradient(circle, ${tint}, transparent 62%)` }}
        />
        <div className="relative flex items-center justify-between gap-3">
          <h2 id="roast-title" className="font-mono text-[11px] uppercase tracking-[0.2em] text-night-foreground/60">
            Roast or toast · @{username}
          </h2>
          <button type="button" onClick={() => dialog.current?.close()} aria-label="Close" className="grid size-9 place-items-center rounded-full text-night-foreground/70 hover:bg-white/10 hover:text-night-foreground">
            <X aria-hidden="true" className="size-5" />
          </button>
        </div>

        <div role="radiogroup" aria-label="Roast or toast" className="relative mx-auto mt-3 grid w-full max-w-xs grid-cols-2 rounded-full border border-white/15 bg-white/5 p-1" data-testid="roast-switch">
          <span
            aria-hidden="true"
            className="absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-full transition-transform duration-300 ease-out"
            style={{ background: `linear-gradient(135deg, ${MODE_STYLE[mode].tint}, color-mix(in srgb, ${MODE_STYLE[mode].tint} 55%, white))`, transform: mode === "toast" ? "translateX(100%)" : "none" }}
          />
          {(["roast", "toast"] as const).map((value) => {
            const Item = MODE_STYLE[value].Icon;
            const active = value === mode;
            return (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => flip(value)}
                className={cn("relative z-10 inline-flex h-9 items-center justify-center gap-2 rounded-full text-sm font-semibold transition-colors", active ? "text-night" : "text-night-foreground/70 hover:text-night-foreground")}
                data-testid={`roast-mode-${value}`}
              >
                <Item aria-hidden="true" className="size-4" />
                {value === "roast" ? "Roast me" : "Toast me"}
              </button>
            );
          })}
        </div>

        <TypedLine key={`${mode}-${line.id}-${round}`} line={line} tint={tint} Icon={Icon} />
      </div>

      <div className="bg-card p-5 sm:px-8">
        <div className="rounded-xl border border-border bg-background/60 p-4" data-testid="roast-receipts">
          <p className="text-sm font-semibold">The receipts</p>
          <p className="mt-1.5 text-sm" data-testid="roast-receipt">
            {line.receipt}
          </p>
          {(line.repos.length > 0 || line.proof) && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {line.repos.map((repo) => (
                <span key={repo} className="max-w-[14rem] truncate rounded-full border border-border px-2.5 py-0.5 font-mono text-xs text-muted-foreground" title={repo}>
                  {repo}
                </span>
              ))}
              {line.proof && <ProofButton target={{ repo: line.proof.repo, claim: { kind: line.proof.claim } }} variant="button" />}
            </div>
          )}
          {shareable && (
            <button type="button" onClick={openTab} className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline" data-testid="roast-open-tab">
              See it in the report
              <ArrowRight aria-hidden="true" className="size-3" />
            </button>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={next}
            disabled={list.length < 2}
            className="inline-flex h-9 items-center gap-2 rounded-md px-3.5 text-sm font-semibold text-night transition-transform hover:scale-[1.03] disabled:opacity-50 disabled:hover:scale-100"
            style={{ background: `linear-gradient(135deg, ${tint}, color-mix(in srgb, ${tint} 55%, white))` }}
            data-testid="roast-next"
          >
            <RefreshCw aria-hidden="true" className="size-4" />
            Another one
          </button>
          <button type="button" onClick={() => flip()} className="inline-flex h-9 items-center gap-2 rounded-md border border-border px-3 text-sm font-medium hover:bg-muted" data-testid="roast-flip">
            {mode === "roast" ? "Be nice instead" : "Roast me instead"}
          </button>
          <button type="button" onClick={() => void copy()} className="inline-flex h-9 items-center gap-2 rounded-md border border-border px-3 text-sm font-medium hover:bg-muted" data-testid="roast-copy">
            <Copy aria-hidden="true" className="size-4" />
            Copy
          </button>
          <button type="button" onClick={() => void share()} className="inline-flex h-9 items-center gap-2 rounded-md border border-border px-3 text-sm font-medium hover:bg-muted" data-testid="roast-share">
            <Share2 aria-hidden="true" className="size-4" />
            Share
          </button>
          <span className="ml-auto font-mono text-xs tabular-nums text-subtle-foreground" data-testid="roast-count">
            {position + 1} of {list.length}
          </span>
        </div>
        <p className="mt-3 text-xs text-subtle-foreground">Every line comes from a rule over this report&apos;s numbers. No AI, nothing made up, and it only teases the code.</p>
      </div>
      </>
      )}
    </dialog>
  );
}

/** The line typing itself in, then a burst of embers or confetti. Reduced motion shows it whole. */
function TypedLine({ line, tint, Icon }: { line: RoastLine; tint: string; Icon: typeof X }) {
  const reduced = useReducedMotion();
  const progress = useProgress(Math.min(1_800, 300 + line.text.length * 22));
  const shown = Math.ceil(progress * line.text.length);
  const done = progress >= 1;
  return (
    <div className="relative mt-6 min-h-[8.5rem] text-center sm:min-h-[9.5rem]">
      <div aria-hidden="true" className={cn("mx-auto grid size-14 place-items-center rounded-full", line.mode === "roast" && "roast-flicker")} style={{ background: `color-mix(in srgb, ${tint} 22%, transparent)`, color: tint }}>
        <Icon className="size-7" />
      </div>
      <p className="sr-only" aria-live="polite" data-testid="roast-line">
        {line.text}
      </p>
      <p aria-hidden="true" className="mx-auto mt-4 max-w-xl text-balance text-xl font-semibold leading-snug tracking-tight sm:text-2xl" data-testid="roast-typed">
        “{line.text.slice(0, shown)}
        {!done && <span className="ml-0.5 inline-block h-[1em] w-[2px] translate-y-[0.15em] [animation:caret-blink_1.1s_steps(1)_infinite]" style={{ background: tint }} />}
        {done && "”"}
      </p>
      {done && !reduced && <Burst mode={line.mode} tint={tint} />}
    </div>
  );
}

/** A one-shot burst: embers rise for a roast, confetti falls for a toast. Positions are fixed, so it's the same every time. */
function Burst({ mode, tint }: { mode: RoastMode; tint: string }) {
  const colors = mode === "roast" ? [tint, "var(--star-3)", "#ffb86b"] : [tint, "var(--star-1)", "var(--star-2)", "var(--star-5)"];
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-visible">
      {Array.from({ length: BURST }, (_, index) => {
        const x = 8 + ((index * 37) % 84);
        const delay = (index * 53) % 400;
        const size = 4 + (index % 3) * 2;
        return (
          <span
            key={index}
            className={mode === "roast" ? "roast-ember" : "roast-confetti"}
            style={
              {
                left: `${x}%`,
                width: size,
                height: mode === "roast" ? size : size * 1.6,
                background: colors[index % colors.length],
                animationDelay: `${delay}ms`,
                "--drift": `${((index * 29) % 60) - 30}px`,
                "--spin": `${(index * 97) % 360}deg`,
              } as React.CSSProperties
            }
          />
        );
      })}
    </div>
  );
}
