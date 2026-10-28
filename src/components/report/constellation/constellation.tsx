"use client";

import { Download, Maximize2, Pause, Play, Sparkles, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "@/components/ui/toast";
import { type Constellation, constellationSummary, skyStats, visibleAt } from "@/lib/constellation";
import { prefersReducedMotion } from "@/lib/use-in-view";
import { cn } from "@/lib/utils";
import { FOCUS_PROJECT_EVENT, OPEN_TAB_EVENT } from "../hub/report-tabs";
import { linkKey, starColor } from "./constellation-map";
import type { SkyHighlight, SkyRenderer } from "./sky-renderer";
import { SkyStage } from "./sky-stage";

const PLAY_MS = 7000;
const DAY_MS = 86_400_000;

const monthYear = (time: number) => new Date(time).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });

/**
 * The Code Constellation: a living 3D sky of the developer's repos with an
 * observatory HUD, a star panel, constellation highlighting, a time machine
 * that replays repos being born, fullscreen exploring, and a wallpaper download.
 */
export function CodeConstellation({ constellation, compact, Heading, owner }: { constellation: Constellation; compact: Constellation; Heading: "h2" | "h3"; owner: string }) {
  const [active, setActive] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const [technology, setTechnology] = useState<string | null>(null);
  const [pinnedTechnology, setPinnedTechnology] = useState<string | null>(null);
  const [time, setTime] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [titleState, setTitleState] = useState<"static" | "waiting" | "typing">("static");
  const rendererRef = useRef<SkyRenderer | null>(null);
  const fullRendererRef = useRef<SkyRenderer | null>(null);
  const sectionRef = useRef<HTMLElement>(null);

  const shownTechnology = technology ?? pinnedTechnology;
  const stats = useMemo(() => skyStats(constellation), [constellation]);
  const summary = constellationSummary(constellation);
  const title = `${owner}'s sky`;
  const timeline = constellation.timeline;
  const start = timeline ? Date.parse(timeline.start) : 0;
  const end = timeline ? Date.parse(timeline.end) : 0;

  const highlight = useMemo<SkyHighlight | null>(() => {
    if (!shownTechnology) return null;
    const stars = new Set([...constellation.stars, ...compact.stars].filter((star) => star.technologies.includes(shownTechnology)).map((star) => star.name));
    const links = new Set([...constellation.links, ...compact.links].filter((link) => link.technologies.includes(shownTechnology)).map((link) => linkKey(link.from, link.to)));
    return { stars, links, label: `${shownTechnology} constellation · ${stars.size} stars` };
  }, [compact, constellation, shownTechnology]);

  // The title types itself once the sky is first seen (not without JavaScript or with reduced motion).
  useEffect(() => {
    if (!prefersReducedMotion()) setTitleState("waiting");
  }, []);
  const onIntro = useCallback(() => setTitleState((state) => (state === "waiting" ? "typing" : state)), []);

  // Time machine playback: sweep from the first repo to the report date.
  useEffect(() => {
    if (!playing || !timeline) return;
    let frame = 0;
    const from = time !== null && time < end ? time : start;
    const began = performance.now() - ((from - start) / Math.max(1, end - start)) * PLAY_MS;
    const step = (now: number) => {
      const progress = Math.min(1, (now - began) / PLAY_MS);
      setTime(start + (end - start) * progress);
      if (progress < 1) frame = requestAnimationFrame(step);
      else {
        setPlaying(false);
        setTime(null);
      }
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
    // Only (re)start when play is pressed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);

  // Fullscreen: lock the page scroll, close with Escape, keep Tab inside.
  useEffect(() => {
    if (!expanded) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [expanded]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (pinned) setPinned(null);
      else if (expanded) setExpanded(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded, pinned]);

  function openProject(name: string) {
    setExpanded(false);
    setPinned(null);
    window.dispatchEvent(new CustomEvent(OPEN_TAB_EVENT, { detail: "projects" }));
    // Let the tab panel unhide before the grid looks for the card.
    window.setTimeout(() => window.dispatchEvent(new CustomEvent(FOCUS_PROJECT_EVENT, { detail: name })), 60);
  }

  async function saveWallpaper() {
    const renderer = (expanded ? fullRendererRef.current : null) ?? rendererRef.current;
    const blob = await renderer?.toPNG(title, `${stats.stars} repos · ${constellation.languages.filter((language) => language.name !== "Other").length} languages · DevPulse AI`);
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${owner.replace(/[^\w-]+/g, "-").toLowerCase()}-devpulse-sky.png`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast("Sky saved as a wallpaper");
  }

  const visibleCount = time === null ? constellation.stars.length : constellation.stars.filter((star) => visibleAt(star, time)).length;

  const stageProps = {
    wide: constellation,
    compact,
    active,
    pinned,
    highlight,
    time,
    stats,
    onActive: setActive,
    onPin: setPinned,
    onOpenProject: openProject,
  };

  const controls = (
    <SkyControls
      constellation={constellation}
      shownTechnology={shownTechnology}
      pinnedTechnology={pinnedTechnology}
      onHoverTechnology={setTechnology}
      onPinTechnology={(name) => setPinnedTechnology((current) => (current === name ? null : name))}
      time={time}
      start={start}
      end={end}
      playing={playing}
      visibleCount={visibleCount}
      onPlay={() => {
        if (playing) setPlaying(false);
        else {
          if (time === null) setTime(start);
          setPlaying(true);
        }
      }}
      onScrub={(value) => {
        setPlaying(false);
        setTime(value >= end ? null : value);
      }}
    />
  );

  const actions = (
    <div className="flex items-center gap-1.5" data-print-hide>
      <button type="button" onClick={saveWallpaper} className={iconButton} data-testid="constellation-wallpaper">
        <Download aria-hidden="true" className="size-3.5" />
        <span className="hidden sm:inline">Wallpaper</span>
        <span className="sr-only sm:hidden">Save as wallpaper</span>
      </button>
      {expanded ? (
        <button type="button" onClick={() => setExpanded(false)} className={iconButton} autoFocus>
          <X aria-hidden="true" className="size-3.5" />
          Close
        </button>
      ) : (
        <button type="button" onClick={() => setExpanded(true)} className={iconButton}>
          <Maximize2 aria-hidden="true" className="size-3.5" />
          <span className="hidden sm:inline">Explore</span>
          <span className="sr-only sm:hidden">Explore fullscreen</span>
        </button>
      )}
    </div>
  );

  const heading = (
    <div className="min-w-0">
      <Heading id={expanded ? undefined : "constellation-title"} className="flex items-center gap-2 font-mono text-[11px] font-normal uppercase tracking-[0.2em] text-night-muted">
        <Sparkles aria-hidden="true" className="size-3.5" style={{ color: "var(--star-1)" }} />
        Code constellation
      </Heading>
      <p className="mt-1.5 font-display text-2xl leading-none text-night-foreground sm:text-3xl">
        <span className="sky-title" data-state={titleState} style={{ ["--chars" as string]: title.length }}>
          {title}
        </span>
      </p>
      <p className="mt-2 text-xs text-night-muted">{summary}</p>
    </div>
  );

  return (
    <section
      ref={sectionRef}
      aria-labelledby="constellation-title"
      className="relative overflow-hidden rounded-2xl border border-night-border bg-night text-night-foreground shadow-2xl shadow-black/20"
      data-testid="constellation"
    >
      <div className="relative z-10 flex flex-wrap items-start justify-between gap-4 px-5 pt-5 sm:px-6">
        {heading}
        {actions}
      </div>

      <div className="mt-3">
        <SkyStage {...stageProps} id="report-sky" paused={expanded} onRenderer={(renderer) => (rendererRef.current = renderer)} onIntro={onIntro} />
      </div>
      {controls}

      {expanded &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`${title}, fullscreen`}
            className="fixed inset-0 z-[70] flex flex-col bg-night text-night-foreground"
            data-testid="constellation-fullscreen"
            onKeyDown={(event) => trapFocus(event)}
          >
            <div className="flex flex-wrap items-start justify-between gap-4 px-5 pt-5 sm:px-8">
              {heading}
              {actions}
            </div>
            <SkyStage {...stageProps} id="full-sky" fullscreen onRenderer={(renderer) => (fullRendererRef.current = renderer)} onIntro={onIntro} />
            {controls}
          </div>,
          document.body,
        )}
    </section>
  );
}

const iconButton =
  "inline-flex items-center gap-1.5 rounded-lg border border-night-border bg-night-foreground/[0.04] px-2.5 py-1.5 text-xs text-night-foreground transition-colors hover:border-night-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--star-1)]";

/** Keeps Tab and Shift+Tab inside the fullscreen dialog. */
function trapFocus(event: React.KeyboardEvent<HTMLDivElement>) {
  if (event.key !== "Tab") return;
  const focusable = [...event.currentTarget.querySelectorAll<HTMLElement>("button:not([hidden]), a[href], input")].filter((element) => !element.closest("[hidden]"));
  if (focusable.length === 0) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

/** Time machine, legend and constellation chips under the sky. */
function SkyControls({
  constellation,
  shownTechnology,
  pinnedTechnology,
  onHoverTechnology,
  onPinTechnology,
  time,
  start,
  end,
  playing,
  visibleCount,
  onPlay,
  onScrub,
}: {
  constellation: Constellation;
  shownTechnology: string | null;
  pinnedTechnology: string | null;
  onHoverTechnology: (name: string | null) => void;
  onPinTechnology: (name: string) => void;
  time: number | null;
  start: number;
  end: number;
  playing: boolean;
  visibleCount: number;
  onPlay: () => void;
  onScrub: (value: number) => void;
}) {
  const current = time ?? end;
  return (
    <div className="relative z-10 flex flex-col gap-4 border-t border-night-border bg-night px-5 py-4 text-xs sm:px-6">
      {constellation.timeline && end > start && (
        <div className="flex items-center gap-3" data-print-hide>
          <button
            type="button"
            onClick={onPlay}
            aria-label={playing ? "Pause the time machine" : "Play the time machine"}
            className="grid size-8 shrink-0 place-items-center rounded-full bg-night-foreground text-night transition-transform hover:scale-105"
            data-testid="constellation-play"
          >
            {playing ? <Pause aria-hidden="true" className="size-3.5" /> : <Play aria-hidden="true" className="ml-0.5 size-3.5" />}
          </button>
          <div className="min-w-0 flex-1">
            <div className="flex justify-between gap-3 font-mono text-[10px] uppercase tracking-[0.18em] text-night-muted">
              <span className="hidden sm:inline">Time machine</span>
              <span data-testid="constellation-time">
                <span className="text-night-foreground">{monthYear(current)}</span> · {visibleCount} of {constellation.stars.length} repos
              </span>
            </div>
            <input
              type="range"
              min={start}
              max={end}
              step={DAY_MS}
              value={current}
              onChange={(event) => onScrub(Number(event.target.value))}
              aria-label="Time machine: show repos created by this date"
              aria-valuetext={`${monthYear(current)}, ${visibleCount} of ${constellation.stars.length} repos`}
              className="sky-range mt-1.5 w-full"
              style={{ ["--progress" as string]: `${((current - start) / (end - start)) * 100}%` }}
              data-testid="constellation-scrubber"
            />
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <ul className="flex flex-wrap gap-x-4 gap-y-1.5" aria-label="Languages">
          {constellation.languages.map((language) => (
            <li key={language.name} className="inline-flex items-center gap-1.5 text-night-muted">
              <span aria-hidden="true" className="size-2 rounded-full shadow-[0_0_8px_currentColor]" style={{ background: starColor(language.color), color: starColor(language.color) }} />
              <span className="text-night-foreground">{language.name}</span>
              <span className="font-mono tabular-nums">{language.count}</span>
            </li>
          ))}
        </ul>
        <p className="text-night-muted">Size = commits · glow = recent · ring = tests · bright moon = CI · moons = tech · dashed = not counted</p>
      </div>

      {constellation.technologies.length > 0 && (
        <div role="group" aria-label="Light up a constellation" className="flex flex-wrap items-center gap-2" data-print-hide>
          <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-night-muted">Constellations</span>
          {constellation.technologies.slice(0, 8).map((item) => (
            <button
              key={item.name}
              type="button"
              aria-pressed={pinnedTechnology === item.name}
              onPointerEnter={() => onHoverTechnology(item.name)}
              onPointerLeave={() => onHoverTechnology(null)}
              onFocus={() => onHoverTechnology(item.name)}
              onBlur={() => onHoverTechnology(null)}
              onClick={() => onPinTechnology(item.name)}
              className={cn(
                "rounded-full border px-3 py-1 transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--star-1)]",
                shownTechnology === item.name
                  ? "border-night-foreground bg-night-foreground text-night shadow-[0_0_18px_rgba(255,255,255,0.25)]"
                  : "border-night-border text-night-foreground hover:border-night-muted",
              )}
              data-testid="constellation-technology"
            >
              {item.name} <span className="font-mono tabular-nums opacity-70">{item.count}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
