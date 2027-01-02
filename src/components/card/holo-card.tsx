"use client";

import { useRef, useState } from "react";
import { usePauseOffscreen } from "@/components/motion/use-pause-offscreen";
import type { Constellation } from "@/lib/constellation";
import type { DevCard } from "@/lib/dev-card";
import { prefersReducedMotion } from "@/lib/use-in-view";
import { cn } from "@/lib/utils";
import { cardStyle, DevCardBack, DevCardFace, DevCardStatsBack } from "./dev-card";

/** Pointer travel (px) after which a press counts as a drag (tilt), not a tap (flip). */
const DRAG_PX = 8;

/**
 * The card you can hold: it tilts toward the pointer (or a dragging finger),
 * and the foil, sparkle and glare follow the light. With `flippable`, a click,
 * tap, Enter or Space turns it over to the stats back. Pointer moves only set
 * CSS variables, once per frame; tilt and flip are transforms. While nobody
 * is touching it, it sways and a foil sweep passes over it, paused off screen.
 */
export function HoloCard({
  card,
  sky,
  front,
  label,
  id,
  className,
  flip = 1,
  flippable = false,
  back = "stats",
}: {
  card: DevCard;
  id: string;
  /** What a screen reader calls a flippable card. */
  label?: string;
  className?: string;
  /** Turn for the reveal: 1 = front, 0 = back, below 0 keeps spinning (each unit is half a turn). */
  flip?: number;
  flippable?: boolean;
  /** What's on the back: the stats, or the plain DevPulse back (while it spins out of the pack). */
  back?: "stats" | "logo";
} & ({ /** The constellation on the developer card's front. */ sky: Constellation; front?: undefined } | { /** A front of its own instead. */ front: React.ReactNode; sky?: undefined })) {
  const ref = useRef<HTMLDivElement>(null);
  const frame = useRef(0);
  const press = useRef<{ x: number; y: number } | null>(null);
  const [flipped, setFlipped] = useState(false);
  usePauseOffscreen(ref);

  function move(event: React.PointerEvent<HTMLDivElement>) {
    const element = ref.current;
    if (!element || prefersReducedMotion()) return;
    const rect = element.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    const y = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      element.dataset.active = "true";
      element.style.setProperty("--rx", `${(0.5 - y) * 22}deg`);
      element.style.setProperty("--ry", `${(x - 0.5) * 26}deg`);
      element.style.setProperty("--px", `${x * 100}%`);
      element.style.setProperty("--py", `${y * 100}%`);
      element.style.setProperty("--hover", "1");
    });
  }

  function leave() {
    const element = ref.current;
    if (!element) return;
    cancelAnimationFrame(frame.current);
    element.dataset.active = "false";
    for (const [name, value] of [["--rx", "0deg"], ["--ry", "0deg"], ["--px", "50%"], ["--py", "50%"], ["--hover", "0"]]) element.style.setProperty(name, value);
  }

  const turn = (1 - flip) * 180 + (flipped ? 180 : 0);
  const edge = card.rarity.tier === "legendary" || card.rarity.tier === "epic";

  return (
    <div
      ref={ref}
      className={cn("dev-card holo w-full", flippable && "cursor-pointer", className)}
      style={{ ...cardStyle(card.rarity.tier), "--flip": `${turn}deg` } as React.CSSProperties}
      data-tier={card.rarity.tier}
      data-active="false"
      data-flipped={flipped}
      onPointerMove={move}
      onPointerLeave={leave}
      onPointerCancel={leave}
      onPointerDown={(event) => {
        press.current = { x: event.clientX, y: event.clientY };
      }}
      onPointerUp={(event) => {
        const start = press.current;
        press.current = null;
        if (event.pointerType !== "mouse") leave();
        if (flippable && start && Math.hypot(event.clientX - start.x, event.clientY - start.y) < DRAG_PX) setFlipped((value) => !value);
      }}
      role={flippable ? "button" : undefined}
      tabIndex={flippable ? 0 : undefined}
      aria-pressed={flippable ? flipped : undefined}
      aria-label={flippable ? label ?? `${card.name}'s developer card: ${card.score} out of 100, ${card.rarity.label}. Press to flip it over.` : undefined}
      onKeyDown={
        flippable
          ? (event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                setFlipped((value) => !value);
              }
            }
          : undefined
      }
    >
      <div className="dev-card-sway">
        <div className="dev-card-tilt">
          <div className="dev-card-frame dev-card-side">
            {sky ? <DevCardFace card={card} sky={sky} id={id} /> : front}
            <span className="holo-sweep" aria-hidden="true" />
            <span className="holo-foil" aria-hidden="true" />
            <span className="holo-sparkle" aria-hidden="true" />
            <span className="holo-glare" aria-hidden="true" />
            {edge && (
              <span className="dev-card-edge" aria-hidden="true">
                <span className="dev-card-edge-spin" />
              </span>
            )}
          </div>
          <div className="dev-card-frame dev-card-side dev-card-side-back">
            {back === "stats" ? <DevCardStatsBack card={card} /> : <DevCardBack />}
            <span className="holo-foil" aria-hidden="true" />
          </div>
        </div>
      </div>
    </div>
  );
}
