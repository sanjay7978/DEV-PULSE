"use client";

import { ArrowRight, CircleCheck, CircleDashed, ExternalLink, GitCommitHorizontal, UserRound, Workflow, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Constellation, Star } from "@/lib/constellation";
import { prefersReducedMotion } from "@/lib/use-in-view";
import { cn } from "@/lib/utils";
import { ProofButton } from "../proof/proof-context";
import { XrayButton } from "../xray/xray-context";
import { usePrintAll } from "../print-mode";
import { ConstellationMap, starColor } from "./constellation-map";
import type { SkyHighlight, SkyRenderer } from "./sky-renderer";

/**
 * One view of the sky: the canvas, the SVG fallback (no JavaScript, print,
 * and the moment before the canvas is ready), an invisible button per star
 * for keyboard and screen readers, the observatory HUD, and the star panel.
 * Used inline in the report and again in fullscreen.
 */

export interface SkyStageProps {
  wide: Constellation;
  compact: Constellation;
  /** Prefix for SVG gradient ids. */
  id: string;
  active: string | null;
  pinned: string | null;
  highlight: SkyHighlight | null;
  /** Time machine moment (ms), or null for everything. */
  time: number | null;
  fullscreen?: boolean;
  /** Stops drawing (the fullscreen copy is open). */
  paused?: boolean;
  onActive: (name: string | null) => void;
  onPin: (name: string | null) => void;
  onOpenProject: (name: string) => void;
  /** Hands the renderer to the parent (for "Save as wallpaper"). */
  onRenderer?: (renderer: SkyRenderer | null) => void;
  /** First time the sky is on screen (starts the title animation). */
  onIntro?: () => void;
  stats: { stars: number; constellations: number; brightest: string | null; span: string | null };
}

const NARROW = 640;

export function SkyStage({
  wide,
  compact,
  id,
  active,
  pinned,
  highlight,
  time,
  fullscreen = false,
  paused = false,
  onActive,
  onPin,
  onOpenProject,
  onRenderer,
  onIntro,
  stats,
}: SkyStageProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<SkyRenderer | null>(null);
  const buttonRefs = useRef(new Map<string, HTMLButtonElement>());
  const azimuthRef = useRef<HTMLSpanElement>(null);
  const dragRef = useRef<{ x: number; moved: number } | null>(null);
  const draggedRef = useRef(false);
  const [narrow, setNarrow] = useState(false);
  const [ready, setReady] = useState(false);
  // The SVG fallback leaves the DOM once the canvas has faded in (it comes back to print).
  const [fallbackGone, setFallbackGone] = useState(false);
  const printAll = usePrintAll();
  const layout = narrow && !fullscreen ? compact : wide;
  const shown = layout.stars.find((star) => star.name === (pinned ?? active)) ?? null;

  // Pick the layout for the stage's width (phones get the taller sky).
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const update = () => setNarrow(stage.clientWidth < NARROW);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!ready || fallbackGone) return;
    const timer = window.setTimeout(() => setFallbackGone(true), 800);
    return () => window.clearTimeout(timer);
  }, [ready, fallbackGone]);

  // Create the renderer for the current layout; it moves the star buttons every frame.
  // The renderer's code loads only when the sky comes near the screen.
  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;
    let cleanup: (() => void) | null = null;
    let cancelled = false;
    const near = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        near.disconnect();
        void import("./sky-renderer").then(({ SkyRenderer }) => {
          if (!cancelled) cleanup = mount(SkyRenderer, canvas, stage);
        });
      },
      { rootMargin: "100% 0px" },
    );
    near.observe(stage);
    return () => {
      cancelled = true;
      near.disconnect();
      cleanup?.();
    };
    // The callbacks are stable enough; re-creating the renderer on every render would restart the intro.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout, fullscreen]);

  function mount(Renderer: typeof SkyRenderer, canvas: HTMLCanvasElement, stage: HTMLDivElement): () => void {
    const reducedMotion = prefersReducedMotion();
    const renderer = new Renderer(canvas, {
      constellation: layout,
      reducedMotion,
      labels: fullscreen ? "all" : "top",
      parallax: 1,
      onFrame: (positions) => {
        for (const [name, position] of positions) {
          const button = buttonRefs.current.get(name);
          if (!button) continue;
          const size = Math.max(28, position.r * 2 + 10);
          button.style.transform = `translate(${position.x - size / 2}px, ${position.y - size / 2}px)`;
          button.style.width = `${size}px`;
          button.style.height = `${size}px`;
          if (button.hidden === position.visible) button.hidden = !position.visible;
        }
      },
    });
    rendererRef.current = renderer;
    renderer.resize(stage.clientWidth, stage.clientHeight);
    setReady(true);
    onRenderer?.(renderer);

    const resize = new ResizeObserver(() => renderer.resize(stage.clientWidth, stage.clientHeight));
    resize.observe(stage);

    // Animate only while on screen and the tab is visible; play the intro the first time it's seen.
    let onScreen = false;
    let introPlayed = false;
    const sync = () => (onScreen && !document.hidden ? renderer.start() : renderer.stop());
    const visibility = new IntersectionObserver(
      (entries) => {
        onScreen = entries.some((entry) => entry.isIntersecting);
        if (onScreen && !introPlayed) {
          introPlayed = true;
          renderer.playIntro();
          onIntro?.();
        }
        sync();
      },
      { threshold: 0.15 },
    );
    visibility.observe(stage);
    document.addEventListener("visibilitychange", sync);

    // Re-read colors when the theme changes.
    const theme = new MutationObserver(() => renderer.readPalette());
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

    const azimuth = window.setInterval(() => {
      if (azimuthRef.current) azimuthRef.current.textContent = renderer.azimuth();
    }, 250);

    return () => {
      window.clearInterval(azimuth);
      resize.disconnect();
      visibility.disconnect();
      theme.disconnect();
      document.removeEventListener("visibilitychange", sync);
      renderer.destroy();
      rendererRef.current = null;
      onRenderer?.(null);
    };
  }

  useEffect(() => rendererRef.current?.setActive(pinned ?? active), [active, pinned, layout]);
  useEffect(() => rendererRef.current?.setHighlight(highlight), [highlight, layout]);
  useEffect(() => rendererRef.current?.setTime(time), [time, layout]);
  useEffect(() => {
    if (paused) rendererRef.current?.stop();
  }, [paused]);

  function onPointerMove(event: React.PointerEvent) {
    const stage = stageRef.current;
    const renderer = rendererRef.current;
    if (!stage || !renderer) return;
    const box = stage.getBoundingClientRect();
    renderer.setPointer(((event.clientX - box.left) / box.width) * 2 - 1, ((event.clientY - box.top) / box.height) * 2 - 1);
    const drag = dragRef.current;
    if (drag && event.buttons > 0) {
      const dx = event.clientX - drag.x;
      drag.x = event.clientX;
      drag.moved += Math.abs(dx);
      if (drag.moved > 6) draggedRef.current = true;
      renderer.dragBy(dx);
    }
  }

  return (
    <div
      ref={stageRef}
      className={cn("relative isolate touch-pan-y select-none overflow-hidden", fullscreen ? "min-h-0 flex-1" : "aspect-[4/5] sm:aspect-[16/9]")}
      onPointerMove={onPointerMove}
      onPointerDown={(event) => {
        dragRef.current = { x: event.clientX, moved: 0 };
        draggedRef.current = false;
      }}
      onPointerUp={() => (dragRef.current = null)}
      onPointerLeave={() => {
        dragRef.current = null;
        rendererRef.current?.setPointer(0, 0);
      }}
      data-testid="constellation-stage"
      data-ready={ready || undefined}
    >
      {/* Static sky: shown without JavaScript, in print, and until the canvas is ready. */}
      {!fallbackGone ? (
        <div aria-hidden="true" className={cn("absolute inset-0 grid place-items-center transition-opacity duration-700 print:static print:opacity-100", ready && "opacity-0")} data-sky-fallback>
          <ConstellationMap constellation={wide} id={`${id}-wide`} animate={false} className="hidden sm:block print:block" />
          <ConstellationMap constellation={compact} id={`${id}-compact`} animate={false} className="sm:hidden print:hidden" />
        </div>
      ) : (
        printAll && (
          <div aria-hidden="true" className="hidden print:static print:grid print:place-items-center" data-sky-fallback>
            <ConstellationMap constellation={wide} id={`${id}-wide`} animate={false} />
          </div>
        )
      )}
      <canvas ref={canvasRef} aria-hidden="true" className={cn("absolute inset-0 size-full opacity-0 transition-opacity duration-500 print:hidden", ready && "opacity-100")} />

      <Hud stats={stats} azimuthRef={azimuthRef} />

      {/* One real button per star, moved onto it every frame. */}
      <div className="absolute inset-0 print:hidden">
        {ready &&
          layout.stars.map((star) => (
            <button
              key={star.name}
              ref={(element) => {
                if (element) buttonRefs.current.set(star.name, element);
                else buttonRefs.current.delete(star.name);
              }}
              type="button"
              aria-label={`${describe(star)}. Show details.`}
              aria-pressed={pinned === star.name}
              className="absolute left-0 top-0 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[var(--night-foreground)]"
              data-testid="constellation-star-button"
              data-star={star.name}
              data-highlight={highlight ? highlight.stars.has(star.name) || undefined : undefined}
              onPointerEnter={() => onActive(star.name)}
              onPointerLeave={() => onActive(null)}
              onFocus={() => onActive(star.name)}
              onBlur={() => onActive(null)}
              onClick={() => {
                if (draggedRef.current) return;
                onPin(pinned === star.name ? null : star.name);
              }}
            />
          ))}
      </div>

      {shown && (
        <StarPanel
          star={shown}
          pinned={pinned === shown.name}
          fullscreen={fullscreen}
          onClose={() => {
            onPin(null);
            onActive(null);
          }}
          onOpenProject={() => onOpenProject(shown.name)}
        />
      )}
    </div>
  );
}

export function describe(star: Star): string {
  return [
    star.name,
    star.language,
    star.commits !== null ? `${star.commits} ${star.commits === 1 ? "commit" : "commits"}` : null,
    star.authoredShare !== null ? `${Math.round(star.authoredShare * 100)}% their code` : null,
    star.technologies.length > 0 ? star.technologies.join(", ") : null,
    star.tests ? "has tests" : null,
    star.ci ? "has CI" : null,
    star.counted ? null : "not counted in the score",
  ]
    .filter(Boolean)
    .join(", ");
}

/** The observatory frame: corner brackets, edge ticks, a turning compass, and live readouts. */
function Hud({ stats, azimuthRef }: { stats: SkyStageProps["stats"]; azimuthRef: React.RefObject<HTMLSpanElement | null> }) {
  const corner = "absolute size-5 border-night-muted/50";
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 font-mono text-[10px] uppercase tracking-[0.18em] text-night-muted">
      <span className={cn(corner, "left-3 top-3 border-l border-t")} />
      <span className={cn(corner, "right-3 top-3 border-r border-t")} />
      <span className={cn(corner, "bottom-3 left-3 border-b border-l")} />
      <span className={cn(corner, "bottom-3 right-3 border-b border-r")} />
      <span className="sky-ticks absolute inset-x-12 top-3 h-1.5" />
      <span className="sky-ticks absolute inset-x-12 bottom-3 h-1.5" />

      <div className="absolute left-5 top-6 hidden flex-col gap-1 sm:flex">
        <span>
          Stars <span className="text-night-foreground">{stats.stars}</span>
        </span>
        <span>
          Constellations <span className="text-night-foreground">{stats.constellations}</span>
        </span>
      </div>
      <div className="absolute right-5 top-5 flex items-center gap-2">
        <span className="hidden sm:inline">
          Az <span ref={azimuthRef} className="tabular-nums text-night-foreground">000°</span>
        </span>
        <svg viewBox="0 0 40 40" className="sky-compass size-9 opacity-70">
          <circle cx="20" cy="20" r="17" fill="none" stroke="currentColor" strokeWidth="0.75" />
          <circle cx="20" cy="20" r="11" fill="none" stroke="currentColor" strokeWidth="0.5" strokeDasharray="1.5 2.5" />
          {Array.from({ length: 12 }, (_, index) => (
            <line key={index} x1="20" y1="3" x2="20" y2={index % 3 === 0 ? 8 : 5.5} stroke="currentColor" strokeWidth="0.75" transform={`rotate(${index * 30} 20 20)`} />
          ))}
          <path d="M20 9 L22 20 L20 18 L18 20 Z" fill="var(--star-1)" />
        </svg>
      </div>
      {stats.brightest && (
        <div className="absolute bottom-6 left-5 hidden max-w-[45%] truncate sm:block">
          Brightest <span className="normal-case tracking-normal text-night-foreground">{stats.brightest}</span>
        </div>
      )}
      {stats.span && <div className="absolute bottom-6 right-5 hidden sm:block">{stats.span}</div>}
    </div>
  );
}

const monthYear = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" }) : null);

/** Glass panel with the star's repo: slides in from the right, or up from the bottom on phones. */
function StarPanel({ star, pinned, fullscreen, onClose, onOpenProject }: { star: Star; pinned: boolean; fullscreen: boolean; onClose: () => void; onOpenProject: () => void }) {
  return (
    <aside
      aria-label={`${star.name} details`}
      data-testid="constellation-panel"
      className={cn(
        "sky-panel absolute z-10 rounded-xl border border-night-border bg-night/75 p-3 text-xs sm:p-4 text-night-foreground shadow-2xl backdrop-blur-xl",
        fullscreen ? "bottom-4 right-4 top-auto w-80 sm:top-16" : "inset-x-2 bottom-2 sm:inset-x-auto sm:bottom-auto sm:right-4 sm:top-14 sm:w-72",
        !pinned && "pointer-events-none",
      )}
    >
      <div className="flex items-start gap-2">
        <span className="mt-1 size-2.5 shrink-0 rounded-full shadow-[0_0_10px_currentColor]" style={{ background: starColor(star.color), color: starColor(star.color) }} />
        <div className="min-w-0 flex-1">
          <p className="break-words font-mono text-sm font-medium">{star.name}</p>
          <p className="mt-0.5 text-night-muted">
            {star.language ?? "No main language"} · born {monthYear(star.createdAt)}
            {star.pushedAt && ` · last push ${monthYear(star.pushedAt)}`}
          </p>
        </div>
        {pinned && (
          <button type="button" onClick={onClose} aria-label="Close details" className="rounded p-0.5 text-night-muted hover:text-night-foreground">
            <X className="size-4" />
          </button>
        )}
      </div>

      {!star.counted && (
        <p className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-night-border px-2 py-0.5 text-night-muted">
          <CircleDashed className="size-3.5" /> Not counted in the score
        </p>
      )}

      {star.technologies.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-1.5 sm:mt-3" aria-label="Technologies">
          {star.technologies.map((technology) => (
            <li key={technology} className="rounded-full border border-night-border bg-night-foreground/5 px-2 py-0.5">
              {technology}
            </li>
          ))}
        </ul>
      )}

      <dl className="mt-2 grid grid-cols-4 gap-1.5 sm:mt-3 sm:grid-cols-2 sm:gap-2">
        <Stat icon={GitCommitHorizontal} label="Commits" value={star.commits === null ? "—" : star.commits.toLocaleString("en-US")} />
        <Stat icon={UserRound} label="Theirs" value={star.authoredShare === null ? "—" : `${Math.round(star.authoredShare * 100)}%`} />
        <Stat icon={CircleCheck} label="Tests" value={star.tests ? "Yes" : "No"} on={star.tests} />
        <Stat icon={Workflow} label="CI" value={star.ci ? "Yes" : "No"} on={star.ci} />
      </dl>

      {pinned ? (
        <div className="mt-3 flex flex-wrap gap-2 sm:mt-4">
          <button
            type="button"
            onClick={onOpenProject}
            className="inline-flex items-center gap-1.5 rounded-lg bg-night-foreground px-3 py-1.5 font-medium text-night transition-transform hover:-translate-y-0.5"
          >
            Open in Projects <ArrowRight className="size-3.5" />
          </button>
          <a
            href={star.url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-night-border px-3 py-1.5 hover:border-night-muted"
          >
            GitHub <ExternalLink className="size-3.5" />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
          <ProofButton
            target={{ repo: star.name }}
            variant="button"
            label="Code"
            className="rounded-lg border-night-border px-3 py-1.5 text-xs font-normal text-night-foreground hover:border-night-muted hover:text-night-foreground"
          />
          <XrayButton
            repo={star.name}
            compact
            className="rounded-lg border-night-border px-3 py-1.5 text-xs font-normal text-night-foreground hover:border-night-muted hover:text-night-foreground"
          />
        </div>
      ) : (
        <p className="mt-3 text-[11px] text-night-muted">Click the star to pin these details</p>
      )}
    </aside>
  );
}

function Stat({ icon: Icon, label, value, on }: { icon: typeof GitCommitHorizontal; label: string; value: string; on?: boolean }) {
  return (
    <div className="min-w-0 rounded-lg border border-night-border/70 bg-night-foreground/[0.03] px-2 py-1 sm:px-2.5 sm:py-1.5">
      <dt className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-night-muted">
        <Icon className="hidden size-3 sm:block" aria-hidden="true" />
        {label}
      </dt>
      <dd className={cn("mt-0.5 truncate font-mono text-xs tabular-nums sm:text-sm", on && "text-[var(--star-1)]")}>{value}</dd>
    </div>
  );
}
