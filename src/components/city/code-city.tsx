"use client";

import { Building2, Download, Maximize2, Moon, Pause, Play, RotateCcw, RotateCw, Sun, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePauseOffscreen } from "@/components/motion/use-pause-offscreen";
import { FOCUS_PROJECT_EVENT } from "@/components/report/hub/report-tabs";
import { ProofButton } from "@/components/report/proof/proof-context";
import { XrayButton } from "@/components/report/xray/xray-context";
import { type City, type CityBuilding, citySummary, type Rotation } from "@/lib/code-city";
import { prefersReducedMotion } from "@/lib/use-in-view";
import { cn } from "@/lib/utils";
import { CitySvg } from "./city-svg";

const PLAY_MS = 5_000;

const percent = (share: number | null) => (share === null ? "unknown" : `${Math.round(share * 100)}%`);
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" }) : "—");

function describe(building: CityBuilding): string {
  const features = [
    building.ghost ? "not counted by the score" : null,
    building.tests ? "tests" : null,
    building.ci ? "CI" : null,
    building.live ? "deployed" : null,
    building.crane ? "pushed in the last 30 days" : null,
    building.spire ? "the busiest original repo" : null,
  ].filter(Boolean);
  return `${building.name}: ${building.floors} floors, ${building.commits ?? 0} commits${features.length > 0 ? `, ${features.join(", ")}` : ""}`;
}

const LEGEND: Array<[string, string]> = [
  ["Height", "commits"],
  ["Width", "technologies in code"],
  ["Lit windows (night)", "tests"],
  ["Red antenna", "CI"],
  ["Green flag", "deployed"],
  ["Crane", "pushed in the last 30 days"],
  ["Gold spire", "the busiest original"],
  ["Dashed outline", "fork, tutorial or mostly others' commits"],
];

function Panel({ building, owner, onClose }: { building: CityBuilding | null; owner: string; onClose?: () => void }) {
  if (!building) {
    return (
      <div className="text-sm">
        <p className="font-medium">How to read the city</p>
        <dl className="mt-3 space-y-1.5">
          {LEGEND.map(([what, means]) => (
            <div key={what} className="flex justify-between gap-3 text-xs">
              <dt className="text-muted-foreground">{what}</dt>
              <dd className="text-right">{means}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 text-xs text-subtle-foreground">Hover, tap or tab to a building for its details.</p>
      </div>
    );
  }
  const facts: Array<[string, string]> = [
    ["Commits", String(building.commits ?? "—")],
    ["Yours", percent(building.authoredShare)],
    ["Tests", building.tests ? "Yes" : "No"],
    ["CI", building.ci ? "Yes" : "No"],
    ["Created", day(building.createdAt)],
    ["Last push", day(building.pushedAt)],
  ];
  return (
    <div className="text-sm" data-testid="city-panel">
      <div className="flex items-start gap-2">
        <span aria-hidden="true" className="mt-1 size-2.5 shrink-0 rounded-sm" style={{ background: building.color }} />
        <div className="min-w-0 flex-1">
          <a href={`https://github.com/${owner}/${building.name}`} target="_blank" rel="noreferrer" className="block truncate font-mono font-semibold hover:text-accent hover:underline">
            {building.name}
          </a>
          <p className="text-xs text-muted-foreground">
            {building.language} district · {building.floors} floors{building.ghost ? " · not counted" : ""}
          </p>
        </div>
        {onClose && (
          <button type="button" onClick={onClose} aria-label="Unpin building" className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground">
            <X aria-hidden="true" className="size-3.5" />
          </button>
        )}
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
        {facts.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-2">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-mono">{value}</dd>
          </div>
        ))}
      </dl>
      {building.technologies.length > 0 && <p className="mt-3 text-xs text-muted-foreground">{building.technologies.join(" · ")}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2" data-print-hide>
        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent(FOCUS_PROJECT_EVENT, { detail: building.name }))}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1 text-xs font-medium hover:border-primary hover:text-primary"
        >
          Open in Projects
        </button>
        <XrayButton repo={building.name} />
        <ProofButton target={{ repo: building.name }} />
      </div>
    </div>
  );
}

/**
 * Code City: the report's repos as an isometric city. The SVG does the
 * drawing; this adds rotation (buttons or a horizontal drag), day and night,
 * a building panel, a time machine over creation dates, fullscreen and a PNG.
 */
export function CodeCity({ city, owner, Heading }: { city: City; owner: string; Heading: "h2" | "h3" }) {
  const ref = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const press = useRef<number | null>(null);
  const [rotation, setRotation] = useState<Rotation>(0);
  const [night, setNight] = useState(false);
  const [time, setTime] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [hovered, setHovered] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const [intro, setIntro] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  usePauseOffscreen(ref);

  // The rise-from-the-ground intro plays once, then turns off so re-ordering buildings doesn't replay it.
  useEffect(() => {
    if (prefersReducedMotion()) return;
    setIntro(true);
    const timer = window.setTimeout(() => setIntro(false), 900 + city.buildings.length * 45);
    return () => window.clearTimeout(timer);
  }, [city.buildings.length]);

  const start = city.timeline ? Date.parse(city.timeline.start) : 0;
  const end = city.timeline ? Date.parse(city.timeline.end) : 0;

  // Time machine playback: walk the slider from the first repo to the last.
  useEffect(() => {
    if (!playing || !city.timeline) return;
    if (prefersReducedMotion()) {
      setTime(null);
      setPlaying(false);
      return;
    }
    const began = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - began) / PLAY_MS);
      setTime(start + (end - start) * progress);
      if (progress < 1) frame = requestAnimationFrame(tick);
      else {
        setPlaying(false);
        setTime(null);
      }
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, city.timeline, start, end]);

  const byName = useMemo(() => new Map(city.buildings.map((building) => [building.name, building])), [city.buildings]);
  const activeName = pinned ?? hovered;
  const active = activeName ? (byName.get(activeName) ?? null) : null;
  const turn = (step: 1 | -1) => setRotation((current) => (((current + step) % 4) + 4) % 4 as Rotation);

  const buildingProps = useCallback(
    (building: CityBuilding): React.SVGProps<SVGGElement> => ({
      role: "button",
      tabIndex: 0,
      "aria-label": describe(building),
      "aria-pressed": pinned === building.name,
      style: { cursor: "pointer" },
      onMouseEnter: () => setHovered(building.name),
      onMouseLeave: () => setHovered((current) => (current === building.name ? null : current)),
      onFocus: () => setHovered(building.name),
      onBlur: () => setHovered((current) => (current === building.name ? null : current)),
      onClick: () => setPinned((current) => (current === building.name ? null : building.name)),
      onKeyDown: (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          setPinned((current) => (current === building.name ? null : building.name));
        }
      },
    }),
    [pinned],
  );

  async function download() {
    const svg = ref.current?.querySelector<SVGSVGElement>("svg[data-city]");
    if (!svg) return;
    const markup = new XMLSerializer().serializeToString(svg);
    const box = svg.viewBox.baseVal;
    const scale = 2400 / box.width;
    const image = new Image();
    const url = URL.createObjectURL(new Blob([markup], { type: "image/svg+xml" }));
    try {
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error("image"));
        image.src = url;
      });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(box.width * scale);
      canvas.height = Math.round(box.height * scale);
      canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
      const link = document.createElement("a");
      link.href = canvas.toDataURL("image/png");
      link.download = `${owner.toLowerCase()}-code-city.png`;
      link.click();
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  useEffect(() => {
    if (fullscreen && !dialog.current?.open) dialog.current?.showModal();
  }, [fullscreen]);

  const control =
    "inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:border-border-strong hover:text-foreground";

  const controls = (
    <div className="flex flex-wrap items-center gap-2" data-print-hide>
      <button type="button" onClick={() => turn(-1)} className={control} aria-label="Rotate the city left" data-testid="city-rotate-left">
        <RotateCcw aria-hidden="true" className="size-3.5" />
      </button>
      <button type="button" onClick={() => turn(1)} className={control} aria-label="Rotate the city right" data-testid="city-rotate">
        <RotateCw aria-hidden="true" className="size-3.5" />
      </button>
      <button type="button" onClick={() => setNight((value) => !value)} className={control} aria-pressed={night} data-testid="city-night">
        {night ? <Sun aria-hidden="true" className="size-3.5" /> : <Moon aria-hidden="true" className="size-3.5" />}
        {night ? "Day" : "Night"}
      </button>
      <button type="button" onClick={download} className={control} data-testid="city-download">
        <Download aria-hidden="true" className="size-3.5" /> PNG
      </button>
      {!fullscreen && (
        <button type="button" onClick={() => setFullscreen(true)} className={control} data-testid="city-fullscreen">
          <Maximize2 aria-hidden="true" className="size-3.5" /> Explore
        </button>
      )}
    </div>
  );

  const scene = (large: boolean) => (
    <div className={cn("grid gap-4", large ? "h-full lg:grid-cols-[1fr_20rem]" : "lg:grid-cols-[1fr_17rem]")}>
      <div
        className={cn("relative overflow-hidden rounded-xl border border-border", large && "min-h-0")}
        onPointerDown={(event) => {
          press.current = event.clientX;
        }}
        onPointerUp={(event) => {
          const startX = press.current;
          press.current = null;
          if (startX !== null && Math.abs(event.clientX - startX) > 60) turn(event.clientX > startX ? -1 : 1);
        }}
      >
        <div key={rotation} className={cn(!intro && "city-turn", "h-full")}>
          <CitySvg
            city={city}
            rotation={rotation}
            night={night}
            time={time}
            selected={activeName}
            animate={intro}
            buildingProps={buildingProps}
            className={cn("block h-auto w-full", large && "h-full")}
            title={citySummary(city)}
            id={large ? "city-full" : "city-main"}
          />
        </div>
      </div>
      <div className="rounded-xl border border-border bg-card p-4">
        <Panel building={active} owner={owner} onClose={pinned ? () => setPinned(null) : undefined} />
      </div>
      {city.timeline && (
        <div className="flex items-center gap-3 lg:col-span-2" data-print-hide>
          <button
            type="button"
            onClick={() => setPlaying((value) => !value)}
            className={control}
            aria-label={playing ? "Pause the time machine" : "Build the city in order"}
            data-testid="city-play"
          >
            {playing ? <Pause aria-hidden="true" className="size-3.5" /> : <Play aria-hidden="true" className="size-3.5" />}
          </button>
          <input
            type="range"
            min={0}
            max={1000}
            value={time === null ? 1000 : Math.round(((time - start) / Math.max(1, end - start)) * 1000)}
            onChange={(event) => {
              setPlaying(false);
              const value = Number(event.target.value);
              setTime(value >= 1000 ? null : start + ((end - start) * value) / 1000);
            }}
            aria-label="Time machine: show the city as it was"
            className="sky-range flex-1"
            data-testid="city-time"
          />
          <span className="w-20 text-right font-mono text-xs text-muted-foreground">{time === null ? "Today" : day(new Date(time).toISOString())}</span>
        </div>
      )}
    </div>
  );

  if (city.buildings.length === 0) return null;

  return (
    <section ref={ref} aria-labelledby="code-city-heading" className="rounded-xl border border-border bg-card p-5 sm:p-6" data-testid="code-city">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <Heading id="code-city-heading" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
            <Building2 aria-hidden="true" className="size-5 text-[var(--star-3)]" />
            Code City
          </Heading>
          <p className="mt-0.5 text-sm text-muted-foreground">Every repo is a building. Turn it, switch to night to see which ones have tests, or rewind time.</p>
        </div>
        {controls}
      </div>
      {!fullscreen && <div data-city-host>{scene(false)}</div>}
      <p className="sr-only">{citySummary(city)}</p>

      {fullscreen && (
        <dialog
          ref={dialog}
          aria-label="Code City, fullscreen"
          onClose={() => setFullscreen(false)}
          className="m-0 h-dvh max-h-none w-screen max-w-none bg-background p-4 text-foreground backdrop:bg-black/70 sm:p-6"
          data-testid="city-dialog"
        >
          <div className="flex h-full flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="flex items-center gap-2 text-lg font-semibold">
                <Building2 aria-hidden="true" className="size-5 text-[var(--star-3)]" /> {owner}&apos;s Code City
              </p>
              <div className="flex items-center gap-2">
                {controls}
                <button type="button" onClick={() => dialog.current?.close()} aria-label="Close" className={control}>
                  <X aria-hidden="true" className="size-3.5" />
                </button>
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-auto">
              {scene(true)}
            </div>
          </div>
        </dialog>
      )}
    </section>
  );
}
