"use client";

import { useEffect, useRef, useState } from "react";
import type { Constellation } from "@/lib/constellation";
import { prefersReducedMotion } from "@/lib/use-in-view";
import { cn } from "@/lib/utils";
import { ConstellationMap } from "./constellation-map";
import { SkyRenderer } from "./sky-renderer";

/**
 * The landing hero's living sky: the sample developer's constellation with
 * the warp-in intro and a pointer tilt. Decorative (aria-hidden); the static
 * SVG shows until the canvas is ready and when JavaScript is off.
 */
export function LandingSky({ constellation, className }: { constellation: Constellation; className?: string }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const box = boxRef.current;
    const canvas = canvasRef.current;
    if (!box || !canvas) return;
    const renderer = new SkyRenderer(canvas, { constellation, reducedMotion: prefersReducedMotion(), labels: "none", parallax: 0.7 });
    renderer.resize(box.clientWidth, box.clientHeight);
    setReady(true);
    const resize = new ResizeObserver(() => renderer.resize(box.clientWidth, box.clientHeight));
    resize.observe(box);

    let onScreen = false;
    let played = false;
    const sync = () => (onScreen && !document.hidden ? renderer.start() : renderer.stop());
    const visibility = new IntersectionObserver((entries) => {
      onScreen = entries.some((entry) => entry.isIntersecting);
      if (onScreen && !played) {
        played = true;
        renderer.playIntro();
      }
      sync();
    });
    visibility.observe(box);
    document.addEventListener("visibilitychange", sync);

    // The whole page tilts the sky, not just the card.
    const onMove = (event: PointerEvent) => renderer.setPointer((event.clientX / window.innerWidth) * 2 - 1, (event.clientY / window.innerHeight) * 2 - 1);
    window.addEventListener("pointermove", onMove, { passive: true });
    const theme = new MutationObserver(() => renderer.readPalette());
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

    return () => {
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("visibilitychange", sync);
      resize.disconnect();
      visibility.disconnect();
      theme.disconnect();
      renderer.destroy();
    };
  }, [constellation]);

  return (
    <div ref={boxRef} aria-hidden="true" className={cn("relative overflow-hidden", className)} data-testid="landing-constellation" data-ready={ready || undefined}>
      <div className={cn("absolute inset-0 grid place-items-center transition-opacity duration-700", ready && "opacity-0")}>
        <ConstellationMap constellation={constellation} id="landing-sky" labels={false} animate={false} />
      </div>
      <canvas ref={canvasRef} className={cn("absolute inset-0 size-full opacity-0 transition-opacity duration-500", ready && "opacity-100")} />
    </div>
  );
}
