"use client";

import { useRef } from "react";
import { usePauseOffscreen } from "@/components/motion/use-pause-offscreen";
import type { Constellation } from "@/lib/constellation";
import type { DevCard } from "@/lib/dev-card";
import { prefersReducedMotion } from "@/lib/use-in-view";
import { cn } from "@/lib/utils";
import { cardStyle, DevCardBack, DevCardFace } from "./dev-card";

/**
 * The card you can hold: it tilts toward the pointer (or a dragging finger),
 * and the foil, sparkle and glare follow the light. Pointer moves only set
 * CSS variables, once per frame; the tilt is a transform. While nobody is
 * touching it, it sways gently, paused off screen.
 */
export function HoloCard({ card, sky, id, className, flip = 0 }: { card: DevCard; sky: Constellation; id: string; className?: string; /** 0 = back, 1 = front (for the reveal). */ flip?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const frame = useRef(0);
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

  return (
    <div
      ref={ref}
      className={cn("dev-card holo", className)}
      style={{ ...cardStyle(card.rarity.tier), "--flip": `${(1 - flip) * 180}deg` } as React.CSSProperties}
      data-active="false"
      onPointerMove={move}
      onPointerLeave={leave}
      onPointerCancel={leave}
      onPointerUp={(event) => event.pointerType !== "mouse" && leave()}
    >
      <div className="dev-card-sway">
        <div className="dev-card-tilt">
          <div className="dev-card-frame dev-card-side">
            <DevCardFace card={card} sky={sky} id={id} />
            <span className="holo-foil" aria-hidden="true" />
            <span className="holo-sparkle" aria-hidden="true" />
            <span className="holo-glare" aria-hidden="true" />
          </div>
          <div className="dev-card-frame dev-card-side dev-card-side-back">
            <DevCardBack />
            <span className="holo-foil" aria-hidden="true" />
          </div>
        </div>
      </div>
    </div>
  );
}
