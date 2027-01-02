"use client";

import { useEffect, useRef } from "react";
import { HEATMAP_ID, heatmapCell, heatmapSize } from "@/components/wrapped/heatmap";
import { type ChapterStrip, STRIP_COLUMNS } from "@/lib/chapter-days";
import { prefersReducedMotion } from "@/lib/use-in-view";
import { cn } from "@/lib/utils";
import { formatDay } from "@/lib/wrapped";

/** How far above the screen a square starts when the calendar has scrolled away. */
const ABOVE_PX = 24;

/**
 * The weeks around a chapter, one square per day. The first time it scrolls
 * into view each square flies in from its own place in the hero's calendar,
 * then the days the chapter covers light up (`.day-strip` in globals.css).
 * The finished strip is what the server sends; decoration for the dates in
 * the chapter's text, so hidden from screen readers.
 */
export function DayStrip({ strip, calendar, color, className }: { strip: ChapterStrip; calendar: { from: string; length: number }; color: string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const { from, length } = calendar;

  useEffect(() => {
    const element = ref.current;
    if (!element || prefersReducedMotion() || typeof IntersectionObserver === "undefined") return;
    // Already on screen: never hide it.
    if (element.getBoundingClientRect().top < window.innerHeight) return;
    element.dataset.state = "waiting";
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        const hero = document.getElementById(HEATMAP_ID)?.getBoundingClientRect();
        const size = heatmapSize(length, from);
        const squares = [...element.querySelectorAll<HTMLElement>("[data-day]")];
        // All the reading first, then all the writing: one layout, not one per square.
        const places = squares.map((square) => square.getBoundingClientRect());
        squares.forEach((square, order) => {
          const place = places[order];
          const scale = hero ? hero.width / size.width : 1;
          const cell = heatmapCell(Number(square.dataset.day), from);
          const x = hero ? hero.left + cell.x * scale : place.left;
          const y = Math.max(-ABOVE_PX, hero ? hero.top + cell.y * scale : -ABOVE_PX);
          square.style.setProperty("--from-x", `${x - place.left}px`);
          square.style.setProperty("--from-y", `${Math.min(0, y - place.top)}px`);
        });
        element.dataset.state = "settling";
      },
      { rootMargin: "0px 0px -8% 0px" },
    );
    observer.observe(element);
    return () => {
      observer.disconnect();
      delete element.dataset.state;
    };
  }, [from, length]);

  return (
    <div ref={ref} className={cn("day-strip pointer-events-none", className)} style={{ "--lit": color } as React.CSSProperties} aria-hidden="true" data-testid="day-strip">
      <div className="grid gap-[2px]" style={{ gridTemplateColumns: `repeat(${STRIP_COLUMNS}, minmax(0, 1fr))` }}>
        {strip.days.map(({ index, level, covered }, order) => (
          <span key={index} className="relative aspect-square rounded-[2px] bg-border/60">
            {(level > 0 || covered) && (
              <span data-day={index} className="day-square absolute inset-0 rounded-[2px]" style={{ "--order": order % STRIP_COLUMNS, background: level > 0 ? `var(--contrib-${level})` : undefined } as React.CSSProperties}>
                {/* A covered day without contributions is an outline, so a quiet stretch never looks busy. */}
                {covered && <span data-covered className={cn("day-lit absolute inset-0 rounded-[2px]", level === 0 && "border")} style={level > 0 ? { background: "var(--lit)" } : { borderColor: "var(--lit)" }} />}
              </span>
            )}
          </span>
        ))}
      </div>
      <p className="mt-1.5 flex justify-between text-xs text-subtle-foreground">
        <span>{formatDay(strip.from)}</span>
        <span>{formatDay(strip.to)}</span>
      </p>
    </div>
  );
}
