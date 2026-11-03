"use client";

import { useEffect, useRef } from "react";
import { seeded } from "@/components/wrapped/motion";
import { prefersReducedMotion } from "@/lib/use-in-view";

const CELL = 12;
const GAP = 4;
const STEP = CELL + GAP;
/** The waves move slowly, so 30 fps looks the same as 60 at half the work. */
const FRAME_MS = 1000 / 30;
/** Past this the grid is a background texture; extra pixels only cost time. */
const MAX_RATIO = 1.5;

function palette(): string[] {
  const style = getComputedStyle(document.documentElement);
  return [0, 1, 2, 3, 4].map((level) => style.getPropertyValue(`--contrib-${level}`).trim() || "#161b22");
}

/** One pre-drawn rounded cell per level, so each frame blits images instead of building paths. */
function sprites(colors: string[], ratio: number): HTMLCanvasElement[] {
  return colors.map((color, level) => {
    const sprite = document.createElement("canvas");
    sprite.width = sprite.height = Math.ceil(CELL * ratio);
    const context = sprite.getContext("2d")!;
    context.scale(ratio, ratio);
    context.globalAlpha = level === 0 ? 0.55 : 0.92;
    context.fillStyle = color;
    context.beginPath();
    context.roundRect(0, 0, CELL, CELL, 2.5);
    context.fill();
    return sprite;
  });
}

/**
 * The landing hero's backdrop: a huge contribution graph. Each cell has a
 * seeded base level; diagonal waves of commits sweep across it and the
 * cursor lights up the cells around it. Canvas 2D, decorative, paused when
 * off screen or hidden; reduced motion draws one still frame.
 *
 * Kept cheap: the grid is drawn once, then each frame redraws only the
 * cells whose level changed since the last frame (a few dozen), from
 * pre-drawn sprites, at 30 fps.
 */
export function ContributionGrid({ className }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;

    let colors = palette();
    let ratio = 1;
    let cells: HTMLCanvasElement[] = [];
    let levels: Uint8Array = new Uint8Array(0);
    /** The level each cell is currently drawn at. */
    let shown: Uint8Array = new Uint8Array(0);
    let columns = 0;
    let rows = 0;
    let width = 0;
    let height = 0;
    const pointer = { x: -9999, y: -9999, strength: 0 };
    const reduced = prefersReducedMotion();

    const cellAt = (column: number, row: number, level: number) => {
      const x = Math.round(column * STEP * ratio);
      const y = Math.round(row * STEP * ratio);
      const size = cells[0].width;
      context.clearRect(x, y, size, size);
      context.drawImage(cells[level], x, y, size, size);
    };

    /** Draws every cell at its resting level. */
    const paintAll = () => {
      cells = sprites(colors, ratio);
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.clearRect(0, 0, canvas.width, canvas.height);
      for (let column = 0; column < columns; column++) {
        for (let row = 0; row < rows; row++) cellAt(column, row, levels[column * rows + row]);
      }
      shown = levels.slice();
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      ratio = Math.min(MAX_RATIO, window.devicePixelRatio || 1);
      width = rect.width;
      height = rect.height;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      columns = Math.ceil(width / STEP) + 1;
      rows = Math.ceil(height / STEP) + 1;
      const random = seeded("devpulse");
      levels = Uint8Array.from({ length: columns * rows }, () => {
        const roll = random();
        return roll < 0.55 ? 0 : roll < 0.78 ? 1 : roll < 0.9 ? 2 : roll < 0.97 ? 3 : 4;
      });
      paintAll();
    };

    const draw = (time: number) => {
      if (reduced) return;
      const t = time / 1000;
      const reach = pointer.strength > 0.01 ? 140 : 0;
      for (let column = 0; column < columns; column++) {
        for (let row = 0; row < rows; row++) {
          const index = column * rows + row;
          let level = levels[index];
          // Two diagonal waves of activity sweeping left to right.
          const wave = Math.sin(column * 0.18 - row * 0.12 - t * 1.4) + Math.sin(column * 0.07 + row * 0.21 - t * 0.6);
          if (wave > 1.55) level = Math.max(level, wave > 1.85 ? 4 : 3);
          if (reach) {
            const dx = column * STEP + CELL / 2 - pointer.x;
            const dy = row * STEP + CELL / 2 - pointer.y;
            if (Math.abs(dx) < reach && Math.abs(dy) < reach) {
              const near = 1 - Math.sqrt(dx * dx + dy * dy) / reach;
              if (near > 0) level = Math.max(level, Math.min(4, Math.round(near * 4.4 * pointer.strength)));
            }
          }
          // Only cells that changed since the last frame are redrawn.
          if (level !== shown[index]) {
            shown[index] = level;
            cellAt(column, row, level);
          }
        }
      }
    };

    resize();
    let frame = 0;
    let last = 0;
    let running = false;
    const loop = (time: number) => {
      frame = requestAnimationFrame(loop);
      if (time - last < FRAME_MS) return;
      last = time;
      pointer.strength += ((pointer.x > -9000 ? 1 : 0) - pointer.strength) * 0.15;
      draw(time);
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
      if (!running) return;
      const rect = canvas.getBoundingClientRect();
      pointer.x = event.clientX - rect.left;
      pointer.y = event.clientY - rect.top;
    };
    const onLeave = () => {
      pointer.x = -9999;
      pointer.y = -9999;
    };
    let resizeTimer = 0;
    const onResize = () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        resize();
        draw(performance.now());
      }, 150);
    };
    const themes = new MutationObserver(() => {
      colors = palette();
      paintAll();
      draw(performance.now());
    });
    themes.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    window.addEventListener("resize", onResize);
    return () => {
      stop();
      window.clearTimeout(resizeTimer);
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
