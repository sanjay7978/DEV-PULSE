"use client";

import { useEffect, useRef, useState } from "react";
import { prefersReducedMotion } from "@/lib/use-in-view";

const DURATION_MS = 1_600;
const easeOut = (t: number) => 1 - (1 - t) ** 3;

/**
 * A commit count that counts up from zero once, when it scrolls into view.
 * The server sends the real number, and a screen reader only ever gets that
 * one. Only for counts of things: a score must never be shown half-counted
 * (`CountUp`).
 */
export function CommitCount({ value, className }: { value: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(value);

  useEffect(() => {
    const element = ref.current;
    // Already on screen: the reader has seen the number, so it stays.
    if (!element || prefersReducedMotion() || typeof IntersectionObserver === "undefined" || element.getBoundingClientRect().top < window.innerHeight) return;
    let frame = 0;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        const start = performance.now();
        const tick = (now: number) => {
          const progress = Math.min(1, Math.max(0, (now - start) / DURATION_MS));
          setShown(Math.round(value * easeOut(progress)));
          if (progress < 1) frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
      },
      { threshold: 0.6 },
    );
    observer.observe(element);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      setShown(value);
    };
  }, [value]);

  const final = value.toLocaleString("en-US");
  return (
    <span ref={ref} className={className} data-testid="commit-count">
      <span className="sr-only">{final}</span>
      {/* The final number holds the width, so nothing around it moves. */}
      <span aria-hidden="true" className="inline-grid tabular-nums">
        <span className="invisible col-start-1 row-start-1">{final}</span>
        <span className="col-start-1 row-start-1" data-count>
          {shown.toLocaleString("en-US")}
        </span>
      </span>
    </span>
  );
}
