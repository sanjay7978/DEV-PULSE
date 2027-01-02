"use client";

/* eslint-disable @next/next/no-img-element -- GitHub avatars; next/image would need a remote pattern for one small image. */
import { ChevronLeft, ChevronRight, Download, Pause, Play, RotateCcw, Share2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "@/components/ui/toast";
import { prefersReducedMotion } from "@/lib/use-in-view";
import { OPEN_WRAPPED_EVENT, pickSlides, slideSummary, type WrappedReport, wrappedStats } from "@/lib/wrapped";
import { cn } from "@/lib/utils";
import { easeOut, seeded, span } from "./motion";
import { Slide, SLIDE_ACCENTS } from "./slides";

/** How long each slide plays before moving on. The last slide (the card) stays. */
export const SLIDE_MS = 6_000;
/** A press longer than this pauses instead of moving. */
const HOLD_MS = 220;

/**
 * The slides of Year in code: the report's last year as a full-screen story.
 * Opened by the OPEN_WRAPPED_EVENT window event (the page's Play button) or
 * by arriving with `#play`, where old /wrapped links are redirected.
 * Every slide is a pure function of its progress, so pausing, reduced motion
 * (which shows each slide finished and never auto-advances) and screenshots
 * all see the same thing.
 */
export function WrappedPlayer({
  report,
  cardUrl,
  shareUrl,
  timeline,
}: {
  report: WrappedReport;
  /** The PNG behind "Download image". */
  cardUrl: string;
  /** The link "Share" sends; relative to this site. */
  shareUrl: string;
  /** The heading of the timeline below, which the last slide links to. */
  timeline: string;
}) {
  const stats = useMemo(() => wrappedStats(report), [report]);
  const slides = useMemo(() => pickSlides(stats), [stats]);
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reduced, setReduced] = useState(false);
  const elapsed = useRef(0);
  const press = useRef<{ at: number; x: number } | null>(null);
  const last = slides.length - 1;
  const id = slides[Math.min(index, last)];

  const go = useCallback(
    (next: number) => {
      const target = Math.max(0, Math.min(last, next));
      elapsed.current = 0;
      setIndex(target);
      setProgress(prefersReducedMotion() ? 1 : 0);
    },
    [last],
  );

  const show = useCallback(() => {
    setReduced(prefersReducedMotion());
    setOpen(true);
    setPaused(false);
    go(0);
    if (!dialog.current?.open) dialog.current?.showModal();
  }, [go]);

  useEffect(() => {
    window.addEventListener(OPEN_WRAPPED_EVENT, show);
    return () => window.removeEventListener(OPEN_WRAPPED_EVENT, show);
  }, [show]);

  useEffect(() => {
    if (window.location.hash !== "#play") return;
    // Drop the hash, so a reload shows the page instead of playing again.
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    show();
  }, [show]);

  // The clock: advances the current slide while open, playing, and visible.
  useEffect(() => {
    if (!open || reduced) return;
    let frame = 0;
    let previous = performance.now();
    const tick = (now: number) => {
      const delta = Math.min(100, now - previous);
      previous = now;
      if (!paused && document.visibilityState === "visible") {
        elapsed.current += delta;
        if (elapsed.current >= SLIDE_MS && index < last) {
          go(index + 1);
        } else {
          setProgress(Math.min(1, elapsed.current / SLIDE_MS));
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [open, reduced, paused, index, last, go]);

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      go(index + 1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      go(index - 1);
    } else if (event.key === " " && !(event.target as HTMLElement).closest("button, a")) {
      event.preventDefault();
      setPaused((value) => !value);
    }
  }

  // Tap the left third to go back and the rest to go forward; press and hold to pause.
  function onPointerDown(event: React.PointerEvent) {
    if ((event.target as HTMLElement).closest("button, a")) return;
    press.current = { at: performance.now(), x: event.clientX };
    setPaused(true);
  }
  function onPointerUp(event: React.PointerEvent<HTMLElement>) {
    const started = press.current;
    press.current = null;
    if (!started) return;
    setPaused(false);
    if (performance.now() - started.at > HOLD_MS) return;
    const box = event.currentTarget.getBoundingClientRect();
    go(started.x - box.left < box.width / 3 ? index - 1 : index + 1);
  }

  async function share() {
    const url = new URL(shareUrl, window.location.origin).toString();
    const text = `${stats.name}'s year in code: ${stats.archetype.title}. #DevPulse`;
    if (navigator.share) {
      try {
        await navigator.share({ title: `${stats.name}'s year in code`, text, url });
      } catch {
        // Cancelled.
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      toast("Link copied");
    } catch {
      toast("Couldn't copy the link");
    }
  }

  /** The timeline is further down this same page. */
  function showTimeline() {
    dialog.current?.close();
    document.getElementById("story-timeline")?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
  }

  const accent = SLIDE_ACCENTS[id];
  const p = reduced ? 1 : progress;
  const stars = useMemo(() => {
    const random = seeded(stats.username);
    return Array.from({ length: 70 }, () => ({ x: random() * 100, y: random() * 100, r: random() * 1.4 + 0.4, delay: random() * 6, duration: 3 + random() * 4 }));
  }, [stats.username]);

  const cardActions = (
    <div className="flex flex-wrap gap-2">
      <a
        href={cardUrl}
        download={`devpulse-year-${stats.username}.png`}
        className="inline-flex items-center gap-2 rounded-full bg-night-foreground px-4 py-2 text-sm font-semibold text-night transition-transform hover:scale-[1.03] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--star-1)]"
      >
        <Download aria-hidden="true" className="size-4" />
        Download image
      </a>
      <button
        type="button"
        onClick={share}
        className="inline-flex items-center gap-2 rounded-full border border-night-border px-4 py-2 text-sm font-medium text-night-foreground hover:border-night-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--star-1)]"
      >
        <Share2 aria-hidden="true" className="size-4" />
        Share
      </button>
      <button
        type="button"
        onClick={() => go(0)}
        className="inline-flex items-center gap-2 rounded-full border border-night-border px-4 py-2 text-sm font-medium text-night-foreground hover:border-night-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--star-1)]"
      >
        <RotateCcw aria-hidden="true" className="size-4" />
        Replay
      </button>
      <button
        type="button"
        onClick={showTimeline}
        className="inline-flex items-center gap-2 rounded-full border border-night-border px-4 py-2 text-sm font-medium text-night-foreground hover:border-night-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--star-1)]"
      >
        See {timeline.toLowerCase()}
      </button>
    </div>
  );

  const control =
    "grid size-9 place-items-center rounded-full text-night-foreground/85 transition-colors hover:bg-night-foreground/10 hover:text-night-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[color:var(--star-1)]";

  return (
    <dialog
      ref={dialog}
      aria-label={`Year in code for @${stats.username}`}
      onClose={() => setOpen(false)}
      onKeyDown={onKeyDown}
      className="wrapped m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden bg-night p-0 text-night-foreground backdrop:bg-night"
      data-testid="wrapped"
      data-print-hide
    >
      {open && (
        <div className="relative flex h-full items-center justify-center">
          {/* The ambient glow and stars, shared by every slide; the glow takes the slide's colour. */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
            <div className="wrapped-glow absolute -left-1/4 -top-1/4 size-[70vmax] rounded-full opacity-40 blur-3xl" style={{ background: `radial-gradient(circle, ${accent}, transparent 60%)` }} />
            <div
              className="wrapped-glow wrapped-glow-alt absolute -bottom-1/3 -right-1/4 size-[60vmax] rounded-full opacity-25 blur-3xl"
              style={{ background: `radial-gradient(circle, ${accent}, transparent 60%)` }}
            />
            {stars.map((star, starIndex) => (
              <span
                key={starIndex}
                className="wrapped-twinkle absolute rounded-full bg-night-foreground"
                style={{ left: `${star.x}%`, top: `${star.y}%`, width: star.r * 2, height: star.r * 2, animationDelay: `${star.delay}s`, animationDuration: `${star.duration}s` }}
              />
            ))}
            {id === "intro" && !reduced && <Warp p={p} />}
          </div>

          <div className="relative flex h-full w-full max-w-[440px] flex-col sm:h-[min(92dvh,860px)] sm:overflow-hidden sm:rounded-[2rem] sm:border sm:border-night-border/80 sm:bg-night/40 sm:shadow-2xl sm:backdrop-blur-sm">
            <header className="relative z-10 px-4 pt-4">
              <div className="flex gap-1" aria-hidden="true">
                {slides.map((slide, slideIndex) => (
                  <span key={slide} className="h-[3px] flex-1 overflow-hidden rounded-full bg-night-foreground/20">
                    <span
                      className="block h-full rounded-full bg-night-foreground"
                      style={{ width: `${(slideIndex < index ? 1 : slideIndex === index ? (slideIndex === last ? 1 : p) : 0) * 100}%` }}
                    />
                  </span>
                ))}
              </div>
              <div className="mt-3 flex items-center gap-2">
                <img src={stats.avatarUrl} alt="" width={28} height={28} className="size-7 rounded-full border border-night-border" />
                <p className="min-w-0 flex-1 truncate text-sm font-medium">
                  Year in code <span className="font-mono text-xs text-night-muted">@{stats.username}</span>
                </p>
                {!reduced && index < last && (
                  <button type="button" onClick={() => setPaused((value) => !value)} className={control} aria-label={paused ? "Play" : "Pause"} data-testid="wrapped-pause">
                    {paused ? <Play aria-hidden="true" className="size-4" /> : <Pause aria-hidden="true" className="size-4" />}
                  </button>
                )}
                <button type="button" onClick={() => dialog.current?.close()} className={control} aria-label="Close">
                  <X aria-hidden="true" className="size-5" />
                </button>
              </div>
            </header>

            <section
              className="relative flex min-h-0 flex-1 touch-manipulation select-none flex-col overflow-y-auto px-6 pb-6 pt-6 sm:px-8 sm:pb-16"
              onPointerDown={onPointerDown}
              onPointerUp={onPointerUp}
              onPointerCancel={() => {
                press.current = null;
                setPaused(false);
              }}
              aria-roledescription="slide"
              aria-label={`${index + 1} of ${slides.length}`}
              data-slide={id}
              data-testid="wrapped-slide"
            >
              <div key={id} className="flex flex-[1_0_auto] flex-col" style={{ opacity: easeOut(span(p, 0, 0.06)) * 0.4 + 0.6 }}>
                <Slide id={id} stats={stats} p={p} cardActions={cardActions} />
              </div>
            </section>
            <p className="sr-only" aria-live="polite">
              {slideSummary(id, stats)}
            </p>

            {/* Arrows for mouse and keyboard users; on touch, tapping the slide does the same. */}
            <div className="pointer-events-none absolute inset-x-0 bottom-4 z-10 hidden justify-between px-4 sm:flex">
              <button type="button" onClick={() => go(index - 1)} disabled={index === 0} className={cn(control, "pointer-events-auto bg-night/60 disabled:opacity-0")} aria-label="Previous slide">
                <ChevronLeft aria-hidden="true" className="size-5" />
              </button>
              <button type="button" onClick={() => go(index + 1)} disabled={index === last} className={cn(control, "pointer-events-auto bg-night/60 disabled:opacity-0")} aria-label="Next slide">
                <ChevronRight aria-hidden="true" className="size-5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </dialog>
  );
}

/** The intro's jump to light speed: streaks rushing out from the centre. */
function Warp({ p }: { p: number }) {
  const t = span(p, 0, 0.4);
  if (t >= 1) return null;
  const random = seeded("warp");
  return (
    <svg className="absolute inset-0 size-full" viewBox="-100 -100 200 200" preserveAspectRatio="xMidYMid slice">
      {Array.from({ length: 64 }, (_, line) => {
        const angle = random() * Math.PI * 2;
        const start = 8 + random() * 30;
        const reach = start + easeOut(t) * (60 + random() * 80);
        const tail = start + easeOut(Math.max(0, t - 0.15)) * (60 + random() * 80);
        return (
          <line
            key={line}
            x1={Math.cos(angle) * tail}
            y1={Math.sin(angle) * tail}
            x2={Math.cos(angle) * reach}
            y2={Math.sin(angle) * reach}
            stroke="var(--night-foreground)"
            strokeOpacity={0.55 * (1 - t)}
            strokeWidth={0.35}
            strokeLinecap="round"
          />
        );
      })}
    </svg>
  );
}
