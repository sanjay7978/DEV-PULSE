"use client";

import { useLayoutEffect, useState } from "react";
import { prefersReducedMotion } from "@/lib/use-in-view";

/**
 * Plays 0 → 1 over `duration` ms once on mount, reset before the first
 * paint. Reduced motion (and the server) stay at 1, so drawings that are a
 * pure function of progress always render complete without animation.
 */
export function useProgress(duration: number): number {
  const [progress, setProgress] = useState(1);
  useLayoutEffect(() => {
    if (prefersReducedMotion()) return;
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const next = Math.min(1, (now - start) / duration);
      setProgress(next);
      if (next < 1) frame = requestAnimationFrame(tick);
    };
    setProgress(0);
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [duration]);
  return progress;
}
