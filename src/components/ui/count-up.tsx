"use client";

import { useEffect, useRef, useState } from "react";
import { prefersReducedMotion, useInView } from "@/lib/use-in-view";

const DURATION_MS = 1_100;
const easeOut = (t: number) => 1 - (1 - t) ** 3;

/**
 * A number that counts up to `value` when it scrolls into view. The server
 * (and print, and reduced motion) render the final value, so nothing depends
 * on the animation running.
 */
export function CountUp({ value, className, format = (n) => n.toLocaleString("en-US") }: { value: number; className?: string; format?: (n: number) => string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref);
  const [shown, setShown] = useState(value);
  const started = useRef(false);

  useEffect(() => {
    if (!inView || prefersReducedMotion()) {
      setShown(value);
      return;
    }
    // Animate once on first view; later changes (e.g. a role switch) count from the old value.
    const from = started.current ? shown : 0;
    started.current = true;
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const progress = Math.min(1, Math.max(0, (now - start) / DURATION_MS));
      setShown(Math.round(from + (value - from) * easeOut(progress)));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `shown` is the animation's start, not a trigger.
  }, [inView, value]);

  return (
    <span ref={ref} className={className}>
      {format(shown)}
    </span>
  );
}
