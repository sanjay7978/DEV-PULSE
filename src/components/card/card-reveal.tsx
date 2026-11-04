"use client";

import { Check, Download, Link2, Play, Share2, X } from "lucide-react";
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

const OPENING_MS = 2_200;

/** The sealed pack: foil wrapper, a tear strip at the top. */
function Pack({ tear, drop, onOpen }: { tear: number; drop: number; onOpen?: () => void }) {
  return (
    <div
      className="absolute inset-0 grid place-items-center"
      style={{ transform: `translateY(${drop * 70}%)`, opacity: 1 - drop }}
      aria-hidden={onOpen ? undefined : true}
    >
      <div className="card-pack relative w-full" style={{ aspectRatio: "5 / 7.4" }}>
        <div className="card-pack-strip" style={{ transform: `translate(${tear * 30}%, ${-tear * 160}%) rotate(${tear * -12}deg)`, opacity: 1 - tear }} />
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

/** The opening, a pure function of progress: tear, card rises, flips, rarity burst. */
function Opening({ card, sky, id, onDone }: { card: DevCard; sky: Constellation; id: string; onDone: () => void }) {
  const p = useProgress(OPENING_MS);
  useEffect(() => {
    if (p >= 1) onDone();
  }, [p, onDone]);
  const tear = easeOut(span(p, 0, 0.22));
  const drop = easeInOut(span(p, 0.18, 0.5));
  const rise = easeBack(span(p, 0.2, 0.55));
  const flip = easeInOut(span(p, 0.5, 0.82));
  const burst = clamp01(span(p, 0.74, 1));
  const big = card.rarity.tier === "legendary" || card.rarity.tier === "epic";
  return (
    <>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 aspect-square w-[160%] rounded-full"
        style={{
          ...cardStyle(card.rarity.tier),
          transform: `translate(-50%, -50%) scale(${0.2 + burst * (big ? 1.4 : 1)})`,
          opacity: burst > 0 ? (1 - burst) * 0.9 : 0,
          background: "radial-gradient(circle, var(--tier) 0%, transparent 60%)",
        }}
      />
      <div className="absolute inset-0" style={{ transform: `translateY(${(1 - rise) * 35}%) scale(${0.82 + rise * 0.18})`, opacity: Math.min(1, rise * 2) }}>
        <HoloCard card={card} sky={sky} id={`${id}-opening`} flip={flip} />
      </div>
      {drop < 1 && <Pack tear={tear} drop={drop} />}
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
    "inline-flex h-10 items-center gap-2 rounded-full border border-night-border bg-night-foreground/5 px-4 text-sm font-medium text-night-foreground transition-colors hover:bg-night-foreground/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--star-1)]";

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
        <div className="relative flex h-full flex-col items-center justify-center gap-6 overflow-y-auto px-4 py-16">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_50%_at_50%_45%,color-mix(in_oklab,var(--tier)_22%,transparent),transparent_70%)]" />
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            aria-label="Close card"
            className="absolute right-4 top-4 z-10 grid size-10 place-items-center rounded-full text-night-foreground/80 hover:bg-night-foreground/10 hover:text-night-foreground"
          >
            <X aria-hidden="true" className="size-5" />
          </button>

          <div className="relative w-[min(340px,78vw,calc((100dvh-15rem)*5/7))]">
            {/* Reserve the card's box so the layout doesn't jump between phases. */}
            <div className="invisible aspect-[5/7]" />
            <div className="absolute inset-0">
              {phase === "sealed" && <Pack tear={0} drop={0} onOpen={() => setPhase("opening")} />}
              {phase === "opening" && <Opening card={card} sky={sky} id={id} onDone={done} />}
              {phase === "open" && <HoloCard card={card} sky={sky} id={`${id}-open`} flip={1} />}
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
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  <a href={imageUrl} download={`devpulse-card-${card.username.toLowerCase()}.png`} className={action} data-testid="card-download">
                    <Download aria-hidden="true" className="size-4" /> Download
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
                <p className="mt-3 text-xs text-night-muted">Tilt it: move your pointer over the card, or drag on a phone.</p>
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
