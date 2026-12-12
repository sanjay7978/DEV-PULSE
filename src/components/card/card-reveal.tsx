"use client";

import { Check, Download, ExternalLink, Link2, Play, Share2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { LogoMark } from "@/components/logo";
import { toast } from "@/components/ui/toast";
import { useProgress } from "@/components/ui/use-progress";
import { clamp01, easeBack, easeInOut, easeOut, span } from "@/components/wrapped/motion";
import type { Constellation } from "@/lib/constellation";
import { type DevCard, OPEN_CARD_EVENT } from "@/lib/dev-card";
import { prefersReducedMotion } from "@/lib/use-in-view";
import { openWrapped } from "@/lib/wrapped";
import { cardStyle } from "./dev-card";
import { HoloCard } from "./holo-card";

const OPENING_MS = 3_400;

/** The sealed pack: foil wrapper, a tear strip at the top. `shake` and `glow` build the suspense before it tears. */
function Pack({ tear, drop, shake = 0, glow = 0, onOpen }: { tear: number; drop: number; shake?: number; glow?: number; onOpen?: () => void }) {
  // Deterministic jitter that grows with `shake` (no randomness: the animation is a pure function of progress).
  const jitterX = Math.sin(shake * 97) * shake * 2.4;
  const jitterR = Math.sin(shake * 71 + 1) * shake * 2.2;
  return (
    <div
      className="absolute inset-0 grid place-items-center"
      style={{ transform: `translate(${jitterX}%, ${drop * 70}%) rotate(${jitterR}deg)`, opacity: 1 - drop }}
      aria-hidden={onOpen ? undefined : true}
    >
      {/* The rarity leaks out as a glow before the pack opens. */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-[-12%] rounded-[40px]"
        style={{ opacity: glow, background: "radial-gradient(closest-side, var(--tier), transparent)", filter: "blur(18px)" }}
      />
      <div className={onOpen ? "card-pack card-pack-idle relative w-full" : "card-pack relative w-full"} style={{ aspectRatio: "5 / 7.4", boxShadow: glow > 0 ? `0 0 ${40 + glow * 60}px -10px var(--tier)` : undefined }}>
        <div className="card-pack-strip" style={{ transform: `translate(${tear * 40}%, ${-tear * 220}%) rotate(${tear * -22}deg)`, opacity: 1 - tear }} />
        <div className="flex h-full flex-col items-center justify-center gap-4 px-6 text-center">
          <LogoMark className="size-16" />
          <p className="text-xl font-bold tracking-tight">DevPulse</p>
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-night-muted">Developer card · 1 inside</p>
          {onOpen && (
            <button
              type="button"
              onClick={onOpen}
              className="mt-4 inline-flex h-11 items-center gap-2 rounded-full bg-night-foreground px-6 text-sm font-semibold text-night transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--star-1)]"
              data-testid="card-open-pack"
              autoFocus
            >
              Open pack
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** Light rays behind the card, rotating slowly as they burst out. */
function Rays({ amount, turn }: { amount: number; turn: number }) {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute left-1/2 top-1/2 aspect-square w-[260%] rounded-full"
      style={{
        transform: `translate(-50%, -50%) rotate(${turn * 120}deg) scale(${0.3 + amount * 0.9})`,
        opacity: amount * 0.55,
        background: "repeating-conic-gradient(from 0deg, color-mix(in oklab, var(--tier) 70%, white) 0deg 3deg, transparent 3deg 16deg)",
        WebkitMaskImage: "radial-gradient(closest-side, black 20%, transparent 70%)",
        maskImage: "radial-gradient(closest-side, black 20%, transparent 70%)",
      }}
    />
  );
}

/** Legendary only: sparks flying out of the burst. */
function Sparks({ amount }: { amount: number }) {
  return (
    <>
      {Array.from({ length: 16 }, (_, index) => {
        const angle = (index / 16) * Math.PI * 2 + 0.3;
        const distance = 30 + (index % 4) * 14;
        return (
          <span
            key={index}
            aria-hidden="true"
            className="pointer-events-none absolute left-1/2 top-1/2 size-2 rounded-full"
            style={{
              background: index % 2 ? "var(--tier)" : "white",
              transform: `translate(-50%, -50%) translate(${Math.cos(angle) * distance * amount}vmin, ${Math.sin(angle) * distance * amount}vmin) scale(${1 - amount * 0.6})`,
              opacity: amount > 0 ? 1 - amount : 0,
            }}
          />
        );
      })}
    </>
  );
}

/**
 * The opening, a pure function of progress: the pack shakes and glows in the
 * rarity's colour, tears, light rays burst out, the card spins up out of the
 * pack (showing its back, then its front), and a rarity burst lands it.
 */
function Opening({ card, sky, id, onDone }: { card: DevCard; sky: Constellation; id: string; onDone: () => void }) {
  const p = useProgress(OPENING_MS);
  useEffect(() => {
    if (p >= 1) onDone();
  }, [p, onDone]);
  const shake = span(p, 0, 0.3) ** 1.6;
  const glow = easeInOut(span(p, 0.05, 0.32));
  const tear = easeOut(span(p, 0.28, 0.42));
  const drop = easeInOut(span(p, 0.36, 0.6));
  const rise = easeBack(span(p, 0.38, 0.66));
  // Spin from two and a half turns back to the front: -2 → 1 in flip units (half turns).
  const spin = -2 + 3 * easeOut(span(p, 0.38, 0.88));
  const rays = span(p, 0.3, 0.55) * (1 - span(p, 0.85, 1));
  const burst = clamp01(span(p, 0.82, 1));
  const big = card.rarity.tier === "legendary" || card.rarity.tier === "epic";
  return (
    <>
      <Rays amount={easeOut(rays) * (big ? 1 : 0.7)} turn={p} />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 aspect-square w-[170%] rounded-full"
        style={{
          transform: `translate(-50%, -50%) scale(${0.2 + burst * (big ? 1.6 : 1.1)})`,
          opacity: burst > 0 ? (1 - burst) * 0.95 : 0,
          background: "radial-gradient(circle, color-mix(in oklab, var(--tier) 80%, white) 0%, var(--tier) 25%, transparent 62%)",
        }}
      />
      {card.rarity.tier === "legendary" && <Sparks amount={easeOut(burst)} />}
      <div
        className="absolute inset-0"
        style={{ transform: `translateY(${(1 - rise) * 40}%) scale(${0.7 + rise * 0.3})`, opacity: Math.min(1, rise * 2.5) }}
      >
        <HoloCard card={card} sky={sky} id={`${id}-opening`} flip={spin} back="logo" />
      </div>
      {drop < 1 && <Pack tear={tear} drop={drop} shake={shake} glow={glow} />}
    </>
  );
}

/**
 * The card reveal: a pack you open, then the card to tilt, download and share.
 * A native <dialog>, opened by OPEN_CARD_EVENT (card button, dock, ⌘K) or
 * straight away on the card's share page. Reduced motion skips the pack.
 */
export function CardReveal({ card, sky, id, imageUrl, shareUrl, autoOpen = false }: { card: DevCard; sky: Constellation; id: string; imageUrl: string; shareUrl: string; autoOpen?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<"sealed" | "opening" | "open">("sealed");
  const [copied, setCopied] = useState(false);

  const show = useCallback(() => {
    setPhase(prefersReducedMotion() ? "open" : "sealed");
    setOpen(true);
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  useEffect(() => {
    window.addEventListener(OPEN_CARD_EVENT, show);
    return () => window.removeEventListener(OPEN_CARD_EVENT, show);
  }, [show]);
  useEffect(() => {
    if (autoOpen) show();
  }, [autoOpen, show]);

  const done = useCallback(() => setPhase("open"), []);
  const url = () => new URL(shareUrl, window.location.origin).toString();

  async function copy() {
    await navigator.clipboard.writeText(url()).catch(() => undefined);
    setCopied(true);
    toast("Card link copied");
    window.setTimeout(() => setCopied(false), 2_000);
  }

  async function share() {
    if (!navigator.share) return copy();
    try {
      await navigator.share({ title: `${card.name}'s DevPulse card`, text: `${card.rarity.label} · ${card.score}/100 on DevPulse`, url: url() });
    } catch {
      // Cancelled.
    }
  }

  const action =
    "inline-flex h-14 flex-col items-center justify-center gap-1 rounded-xl px-1 text-[11px] sm:h-10 sm:flex-row sm:gap-2 sm:rounded-full sm:px-4 sm:text-sm border border-night-border bg-night-foreground/5 font-medium text-night-foreground transition-colors hover:bg-night-foreground/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--star-1)]";

  return (
    <dialog
      ref={dialog}
      aria-label={`Developer card for @${card.username}`}
      onClose={() => setOpen(false)}
      className="card-reveal m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden bg-night p-0 text-night-foreground backdrop:bg-night"
      style={cardStyle(card.rarity.tier)}
      data-testid="card-reveal"
      data-print-hide
    >
      {open && (
        <div className="relative flex h-full flex-col items-center justify-center gap-6 overflow-y-auto px-4 pb-28 pt-16 sm:pb-16">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_50%_at_50%_45%,color-mix(in_oklab,var(--tier)_22%,transparent),transparent_70%)]" />
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            aria-label="Close card"
            className="absolute right-4 top-4 z-10 grid size-10 place-items-center rounded-full text-night-foreground/80 hover:bg-night-foreground/10 hover:text-night-foreground"
          >
            <X aria-hidden="true" className="size-5" />
          </button>

          <div className="relative w-[min(92vw,calc((100dvh-13rem)*5/7))] sm:w-[min(420px,80vw,calc((100dvh-15rem)*5/7))]">
            {/* Reserve the card's box so the layout doesn't jump between phases. */}
            <div className="invisible aspect-[5/7]" />
            <div className="absolute inset-0">
              {phase === "sealed" && <Pack tear={0} drop={0} onOpen={() => setPhase("opening")} />}
              {phase === "opening" && <Opening card={card} sky={sky} id={id} onDone={done} />}
              {phase === "open" && <HoloCard card={card} sky={sky} id={`${id}-open`} flippable />}
            </div>
          </div>

          <div className="relative min-h-24 text-center" aria-live="polite">
            {phase === "open" ? (
              <>
                <p className="text-sm text-night-muted" data-testid="card-rarity-reason">
                  <span className="font-semibold" style={{ color: "var(--tier)" }}>
                    {card.rarity.label}
                  </span>{" "}
                  · {card.rarity.reason}
                </p>
                <div className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-5 gap-1.5 border-t border-night-border bg-night/95 px-2 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:static sm:mt-4 sm:flex sm:flex-wrap sm:justify-center sm:gap-2 sm:border-0 sm:bg-transparent sm:p-0">
                  <a href={imageUrl} download={`devpulse-card-${card.username.toLowerCase()}.png`} className={action} data-testid="card-download">
                    <Download aria-hidden="true" className="size-4" /> Download
                  </a>
                  <a href={imageUrl} target="_blank" rel="noreferrer" className={action}>
                    <ExternalLink aria-hidden="true" className="size-4" /> Open image
                  </a>
                  <button type="button" onClick={copy} className={action}>
                    {copied ? <Check aria-hidden="true" className="size-4" /> : <Link2 aria-hidden="true" className="size-4" />} {copied ? "Copied" : "Copy link"}
                  </button>
                  <button type="button" onClick={share} className={action}>
                    <Share2 aria-hidden="true" className="size-4" /> Share
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      dialog.current?.close();
                      openWrapped();
                    }}
                    className={action}
                  >
                    <Play aria-hidden="true" className="size-4" /> Play Wrapped
                  </button>
                </div>
                <p className="mt-3 text-xs text-night-muted">Tilt it with your pointer (or drag on a phone). Click or tap it to flip it over.</p>
              </>
            ) : (
              <p className="text-sm text-night-muted">{phase === "sealed" ? `@${card.username}'s card is inside.` : "Opening…"}</p>
            )}
          </div>
        </div>
      )}
    </dialog>
  );
}
