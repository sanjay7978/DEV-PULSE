"use client";

import { Download, LoaderCircle, Music, Pause, Play, RotateCcw, Share2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useOpenedOnce } from "@/components/ui/use-opened-once";
import { toast } from "@/components/ui/toast";
import { compose, explainScore, type Layer, LAYERS, OPEN_SYMPHONY_EVENT, type SymphonyReport, weekAt } from "@/lib/symphony";
import { prefersReducedMotion } from "@/lib/use-in-view";
import { cn } from "@/lib/utils";
import { formatDay, isoDate } from "@/lib/wrapped";
import { type SymphonyEngine } from "./synth";
import { Visualizer } from "./visualizer";

const CELL = 11;
const GAP = 3;
const LAYER_LABELS: Record<Layer, string> = { melody: "Melody", bass: "Bass", drums: "Drums", pad: "Pads" };
const ALL_ON: Record<Layer, boolean> = { melody: true, bass: true, drums: true, pad: true };

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
const dayNumber = (date: string) => Math.round(Date.parse(`${date}T00:00:00Z`) / 86_400_000);

/**
 * Code symphony: the contribution calendar played as music. The grid is the
 * sheet music: a playhead sweeps it week by week and each square flashes as
 * its note plays. The audio context starts only when Play is pressed.
 */
export function SymphonyPlayer({ report, shareUrl, autoOpen = false }: { report: SymphonyReport; shareUrl: string; autoOpen?: boolean }) {
  const score = useMemo(() => compose(report), [report]);
  const legend = useMemo(() => (score ? explainScore(score) : []), [score]);
  const dialog = useRef<HTMLDialogElement>(null);
  const engine = useRef<SymphonyEngine | null>(null);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(-1);
  const [layers, setLayers] = useState<Record<Layer, boolean>>(ALL_ON);
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);
  const [rendering, setRendering] = useState(false);
  const [reduced, setReduced] = useState(false);
  // The body (sheet music, legend, controls) renders only once opened.
  const [opened, markOpened] = useOpenedOnce(autoOpen);

  const show = useCallback(() => {
    setReduced(prefersReducedMotion());
    markOpened();
    if (!dialog.current?.open) dialog.current?.showModal();
  }, [markOpened]);

  useEffect(() => {
    window.addEventListener(OPEN_SYMPHONY_EVENT, show);
    if (autoOpen) show();
    return () => window.removeEventListener(OPEN_SYMPHONY_EVENT, show);
  }, [autoOpen, show]);

  useEffect(() => () => engine.current?.dispose(), []);

  // Follow the engine's clock while playing (whole weeks only under reduced motion).
  useEffect(() => {
    if (!playing || !score) return;
    let frame = 0;
    let last = -1;
    const tick = () => {
      const step = engine.current?.position() ?? 0;
      const shown = reduced ? weekAt(score, Math.floor(step)) * 7 - score.offset : Math.floor(step * 2) / 2;
      if (shown !== last) {
        last = shown;
        setPosition(step);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, reduced, score]);

  const getEngine = useCallback(async () => {
    if (!score) return null;
    if (!engine.current) {
      const { SymphonyEngine } = await import("./synth");
      engine.current = new SymphonyEngine(score, () => {
        setPlaying(false);
        setPosition(-1);
      });
      for (const layer of Object.keys(layers) as Layer[]) engine.current.setLayer(layer, layers[layer]);
    }
    return engine.current;
  }, [score, layers]);

  async function toggle() {
    const synth = await getEngine();
    if (!synth) return;
    if (synth.playing) {
      synth.pause();
      setPlaying(false);
      return;
    }
    await synth.play();
    setAnalyser(synth.analyserNode);
    setPlaying(true);
  }

  async function restart() {
    const synth = await getEngine();
    if (!synth) return;
    synth.seek(0);
    if (!synth.playing) {
      await synth.play(0);
      setAnalyser(synth.analyserNode);
      setPlaying(true);
    }
  }

  async function seekTo(day: number) {
    const synth = await getEngine();
    if (!synth) return;
    synth.seek(day);
    setPosition(day);
    if (!synth.playing) {
      await synth.play(day);
      setAnalyser(synth.analyserNode);
      setPlaying(true);
    }
  }

  function toggleLayer(layer: Layer) {
    const next = { ...layers, [layer]: !layers[layer] };
    setLayers(next);
    engine.current?.setLayer(layer, next[layer]);
  }

  async function download() {
    if (!score) return;
    setRendering(true);
    try {
      const { renderWav } = await import("./synth");
      const blob = await renderWav(score, layers);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `devpulse-symphony-${score.username.toLowerCase()}.wav`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch {
      toast("This browser couldn't render the audio.");
    } finally {
      setRendering(false);
    }
  }

  async function share() {
    const url = new URL(shareUrl, window.location.origin).toString();
    try {
      if (navigator.share) await navigator.share({ title: "My year in code, as music", url });
      else {
        await navigator.clipboard.writeText(url);
        toast("Link copied");
      }
    } catch {
      // Cancelled.
    }
  }

  function close() {
    engine.current?.pause();
    setPlaying(false);
    dialog.current?.close();
  }

  const name = report.profile.name ?? report.profile.username;
  const elapsed = score && position >= 0 ? Math.min(score.steps, position) * score.stepSeconds : 0;
  const currentWeek = score && position >= 0 ? weekAt(score, Math.floor(position)) : -1;

  return (
    <dialog
      ref={dialog}
      aria-labelledby="symphony-title"
      onClose={() => {
        engine.current?.pause();
        setPlaying(false);
      }}
      onClick={(event) => {
        if (event.target === dialog.current) close();
      }}
      className="glass-blur m-0 mx-auto mt-[4vh] max-h-[92vh] w-[min(60rem,calc(100vw-1.5rem))] overflow-y-auto rounded-2xl border border-border p-0 text-foreground shadow-2xl backdrop:bg-black/60 dialog-in"
      data-testid="symphony-player"
      data-print-hide
    >
      {opened && (
      <>
      <div className="relative overflow-hidden bg-night px-5 pb-5 pt-4 text-night-foreground sm:px-7">
        <div aria-hidden="true" className="pointer-events-none absolute -top-24 left-1/2 size-[30rem] -translate-x-1/2 rounded-full opacity-25 blur-3xl" style={{ background: "radial-gradient(circle, var(--contrib-3), transparent 65%)" }} />
        <div className="relative flex items-start justify-between gap-4">
          <div>
            <p className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.2em] text-night-foreground/60">
              <Music aria-hidden="true" className="size-3.5" />
              Code symphony
            </p>
            <h2 id="symphony-title" className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
              {name}&apos;s year, as music
            </h2>
            {score && (
              <p className="mt-2 flex flex-wrap gap-2 font-mono text-xs text-night-foreground/70" data-testid="symphony-meta">
                <span className="rounded-full border border-white/15 px-2 py-0.5">
                  {score.key.name} {score.mode}
                </span>
                <span className="rounded-full border border-white/15 px-2 py-0.5">{score.bpm} bpm</span>
                <span className="rounded-full border border-white/15 px-2 py-0.5">{clock(score.steps * score.stepSeconds)}</span>
                <span className="rounded-full border border-white/15 px-2 py-0.5">{score.stats.activeDays} notes</span>
              </p>
            )}
          </div>
          <button type="button" onClick={close} aria-label="Close" className="grid size-9 place-items-center rounded-full text-night-foreground/70 hover:bg-white/10 hover:text-night-foreground">
            <X aria-hidden="true" className="size-5" />
          </button>
        </div>

        {score ? (
          <>
            <Grid score={score} position={position} playing={playing} reduced={reduced} onSeek={(day) => void seekTo(day)} />
            {!reduced && (
              <div className="relative mt-3">
                <Visualizer analyser={analyser} active={playing} />
              </div>
            )}
            <div className="relative mt-4 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => void toggle()}
                className="grid size-14 place-items-center rounded-full text-night shadow-[0_0_30px_-6px_var(--contrib-4)] transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                style={{ background: "linear-gradient(135deg, var(--contrib-3), var(--contrib-4))" }}
                aria-label={playing ? "Pause" : "Play"}
                data-testid="symphony-play"
              >
                {playing ? <Pause aria-hidden="true" className="size-6 fill-current" /> : <Play aria-hidden="true" className="size-6 translate-x-0.5 fill-current" />}
              </button>
              <button type="button" onClick={() => void restart()} aria-label="Play from the start" className="grid size-10 place-items-center rounded-full border border-white/15 hover:bg-white/10">
                <RotateCcw aria-hidden="true" className="size-4" />
              </button>
              <p className="font-mono text-sm tabular-nums text-night-foreground/80" data-testid="symphony-time">
                {clock(elapsed)} / {clock(score.steps * score.stepSeconds)}
                {currentWeek >= 0 && (
                  <span className="ml-2 text-night-foreground/50">
                    · week of {formatDay(isoDate(dayNumber(score.from) + Math.max(0, currentWeek * 7 - score.offset)))}
                  </span>
                )}
              </p>
              <div className="ml-auto flex flex-wrap gap-1.5" role="group" aria-label="Layers">
                {(Object.keys(LAYERS) as Layer[]).map((layer) => (
                  <button
                    key={layer}
                    type="button"
                    aria-pressed={layers[layer]}
                    onClick={() => toggleLayer(layer)}
                    className={cn(
                      "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                      layers[layer] ? "border-transparent bg-white/90 text-night" : "border-white/20 text-night-foreground/60 line-through hover:text-night-foreground",
                    )}
                  >
                    {LAYER_LABELS[layer]}
                  </button>
                ))}
              </div>
            </div>
          </>
        ) : (
          <p className="relative mt-6 max-w-lg text-sm text-night-foreground/75" data-testid="symphony-empty">
            GitHub didn&apos;t return a contribution calendar for this profile, so there are no notes to play. Every note in a symphony comes from a real day of contributions.
          </p>
        )}
      </div>

      {score && (
        <div className="grid gap-6 bg-card p-5 sm:p-7 md:grid-cols-[1fr_auto]">
          <div>
            <h3 className="text-sm font-semibold">How your year became music</h3>
            <dl className="mt-3 space-y-2 text-sm" data-testid="symphony-legend">
              {legend.map((line) => (
                <div key={line.label} className="grid grid-cols-[5.5rem_1fr] gap-3">
                  <dt className="font-medium">{line.label}</dt>
                  <dd className="text-muted-foreground">{line.text}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="flex flex-row flex-wrap items-start gap-2 md:flex-col">
            <button type="button" onClick={() => void download()} disabled={rendering} className="inline-flex h-9 items-center gap-2 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60" data-testid="symphony-download">
              {rendering ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : <Download aria-hidden="true" className="size-4" />}
              {rendering ? "Rendering…" : "Download WAV"}
            </button>
            <button type="button" onClick={() => void share()} className="inline-flex h-9 items-center gap-2 rounded-md border border-border px-3 text-sm font-medium hover:bg-muted">
              <Share2 aria-hidden="true" className="size-4" />
              Share
            </button>
          </div>
        </div>
      )}
      </>
      )}
    </dialog>
  );
}

/** The calendar as sheet music. Click a square to play from that day. */
function Grid({ score, position, playing, reduced, onSeek }: { score: NonNullable<ReturnType<typeof compose>>; position: number; playing: boolean; reduced: boolean; onSeek: (day: number) => void }) {
  const width = score.weeks * (CELL + GAP) - GAP;
  const height = 7 * (CELL + GAP) - GAP;
  const playhead = position >= 0 ? weekAt(score, Math.floor(position)) : -1;
  const scroller = useRef<HTMLDivElement>(null);
  // On narrow screens the grid scrolls sideways: keep the playhead in view.
  useEffect(() => {
    const element = scroller.current;
    if (!element || playhead < 0 || element.scrollWidth <= element.clientWidth) return;
    const x = (playhead / score.weeks) * element.scrollWidth;
    if (x < element.scrollLeft + 24 || x > element.scrollLeft + element.clientWidth - 48) element.scrollLeft = Math.max(0, x - element.clientWidth / 3);
  }, [playhead, score.weeks]);
  const months = useMemo(() => {
    const labels: Array<{ week: number; label: string }> = [];
    const start = dayNumber(score.from);
    score.days.forEach((_, index) => {
      const date = isoDate(start + index);
      if (date.endsWith("-01")) labels.push({ week: weekAt(score, index), label: new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", timeZone: "UTC" }) });
    });
    return labels;
  }, [score]);

  return (
    <div ref={scroller} className="relative mt-5 overflow-x-auto pb-1" data-testid="symphony-grid" data-playhead={playhead}>
      <svg viewBox={`0 -16 ${width} ${height + 16}`} className="block min-w-[38rem] w-full" role="img" aria-label={`Contribution calendar from ${formatDay(score.from, true)} to ${formatDay(score.to, true)}; each square is a note`}>
        {months.map((month) => (
          <text key={`${month.week}-${month.label}`} x={month.week * (CELL + GAP)} y={-5} fontSize={9} fill="currentColor" opacity={0.5}>
            {month.label}
          </text>
        ))}
        {playhead >= 0 && <rect x={playhead * (CELL + GAP) - 2} y={-2} width={CELL + 4} height={height + 4} rx={4} fill="var(--contrib-4)" opacity={0.18} />}
        {score.levels.map((level, index) => {
          const column = Math.floor((index + score.offset) / 7);
          const row = (index + score.offset) % 7;
          const since = position - index;
          const flash = playing && !reduced && since >= 0 && since < 6 ? 1 - since / 6 : 0;
          const played = position >= 0 && index <= position;
          const fill = level === 0 ? "rgb(255 255 255 / 0.07)" : `var(--contrib-${level})`;
          return (
            <rect
              key={index}
              x={column * (CELL + GAP) - flash * 1.5}
              y={row * (CELL + GAP) - flash * 1.5}
              width={CELL + flash * 3}
              height={CELL + flash * 3}
              rx={2.5}
              fill={flash > 0.5 && level > 0 ? "#ffffff" : fill}
              opacity={position >= 0 && !played ? 0.45 : 1}
              style={{ cursor: "pointer", filter: flash > 0 && level > 0 ? `drop-shadow(0 0 ${4 * flash}px var(--contrib-4))` : undefined }}
              onClick={() => onSeek(index)}
            >
              <title>{`${formatDay(isoDate(dayNumber(score.from) + index))}: ${score.days[index]} contributions`}</title>
            </rect>
          );
        })}
      </svg>
    </div>
  );
}
