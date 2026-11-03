"use client";

import { useEffect, useRef } from "react";
import { seeded } from "@/components/wrapped/motion";
import { prefersReducedMotion } from "@/lib/use-in-view";

const CELL = 12;
const GAP = 4;
const STEP = CELL + GAP;

function palette(): string[] {
  const style = getComputedStyle(document.documentElement);
  return [0, 1, 2, 3, 4].map((level) => style.getPropertyValue(`--contrib-${level}`).trim() || "#161b22");
}

/**
 * The landing hero's backdrop: a huge contribution graph. Each cell has a
 * seeded base level; diagonal waves of commits sweep across it and the
 * cursor lights up the cells around it. Canvas 2D, decorative, paused when
 * off screen or hidden; reduced motion draws one still frame.
 */
export function ContributionGrid({ className }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;

    let colors = palette();
    let columns = 0;
    let rows = 0;
    let base: number[] = [];
    let width = 0;
    let height = 0;
    const pointer = { x: -9999, y: -9999, strength: 0 };
    const reduced = prefersReducedMotion();

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      width = rect.width;
      height = rect.height;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      columns = Math.ceil(width / STEP) + 1;
      rows = Math.ceil(height / STEP) + 1;
      const random = seeded("devpulse");
      base = Array.from({ length: columns * rows }, () => {
        const roll = random();
        return roll < 0.55 ? 0 : roll < 0.78 ? 1 : roll < 0.9 ? 2 : roll < 0.97 ? 3 : 4;
      });
    };

    const draw = (time: number) => {
      context.clearRect(0, 0, width, height);
      const t = time / 1000;
      for (let column = 0; column < columns; column++) {
        for (let row = 0; row < rows; row++) {
          const x = column * STEP;
          const y = row * STEP;
          let level = base[column * rows + row];
          if (!reduced) {
            // Two diagonal waves of activity sweeping left to right.
            const wave = Math.sin(column * 0.18 - row * 0.12 - t * 1.4) + Math.sin(column * 0.07 + row * 0.21 - t * 0.6);
            if (wave > 1.55) level = Math.max(level, wave > 1.85 ? 4 : 3);
            const dx = x + CELL / 2 - pointer.x;
            const dy = y + CELL / 2 - pointer.y;
            const near = 1 - Math.sqrt(dx * dx + dy * dy) / 140;
            if (near > 0) level = Math.max(level, Math.min(4, Math.round(near * 4.4 * pointer.strength)));
          }
          context.globalAlpha = level === 0 ? 0.55 : 0.92;
          context.fillStyle = colors[level];
          context.beginPath();
          context.roundRect(x, y, CELL, CELL, 2.5);
          context.fill();
        }
      }
      context.globalAlpha = 1;
    };

    resize();
    let frame = 0;
    let running = false;
    const loop = (time: number) => {
      pointer.strength += ((pointer.x > -9000 ? 1 : 0) - pointer.strength) * 0.08;
      draw(time);
      frame = requestAnimationFrame(loop);
    };
    const start = () => {
      if (running || reduced) return;
      running = true;
      frame = requestAnimationFrame(loop);
    };
    const stop = () => {
      running = false;
      cancelAnimationFrame(frame);
    };
    draw(0);

    const visibility = new IntersectionObserver(([entry]) => (entry.isIntersecting && !document.hidden ? start() : stop()));
    visibility.observe(canvas);
    const onVisibility = () => (document.hidden ? stop() : start());
    const onMove = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointer.x = event.clientX - rect.left;
      pointer.y = event.clientY - rect.top;
    };
    const onLeave = () => {
      pointer.x = -9999;
      pointer.y = -9999;
    };
    const onResize = () => {
      resize();
      draw(performance.now());
    };
    const themes = new MutationObserver(() => {
      colors = palette();
      draw(performance.now());
    });
    themes.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    window.addEventListener("resize", onResize);
    return () => {
      stop();
      visibility.disconnect();
      themes.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  return <canvas ref={canvasRef} aria-hidden="true" data-print-hide className={className} />;
}
