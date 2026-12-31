"use client";

import { useEffect, useRef, useState } from "react";
import { prefersReducedMotion } from "@/lib/use-in-view";
import { cn } from "@/lib/utils";

const DURATION_MS = 1_100;
const easeOut = (t: number) => 1 - (1 - t) ** 3;

/**
 * A number that rises into place and, when it changes later (a role switch, a
 * lab toggle), counts from the old value to the new one. It never counts from
 * zero: a score that reads "7 / 100" for a moment is a wrong score.
 */
export function CountUp({ value, className, format = (n) => n.toLocaleString("en-US") }: { value: number; className?: string; format?: (n: number) => string }) {
  const [shown, setShown] = useState(value);
  const previous = useRef(value);

  useEffect(() => {
    const from = previous.current;
    if (from === value) return;
    previous.current = value;
    if (prefersReducedMotion()) {
      setShown(value);
      return;
    }
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const progress = Math.min(1, Math.max(0, (now - start) / DURATION_MS));
      setShown(Math.round(from + (value - from) * easeOut(progress)));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  return <span className={cn("rise-in inline-block", className)}>{format(shown)}</span>;
}
