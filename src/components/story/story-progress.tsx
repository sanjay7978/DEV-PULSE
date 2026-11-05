"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

/** A small year rail that follows the reader: one IntersectionObserver over the year sections. */
export function StoryProgress({ years }: { years: number[] }) {
  const [active, setActive] = useState<number | null>(null);

  useEffect(() => {
    const sections = [...document.querySelectorAll<HTMLElement>("[data-story-year]")];
    if (sections.length === 0 || typeof IntersectionObserver === "undefined") return;
    const visible = new Map<number, number>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) visible.set(Number((entry.target as HTMLElement).dataset.storyYear), entry.isIntersecting ? entry.intersectionRatio : 0);
        const best = [...visible].filter(([, ratio]) => ratio > 0).sort((a, b) => a[0] - b[0])[0];
        if (best) setActive(best[0]);
      },
      { rootMargin: "-35% 0px -55% 0px", threshold: [0, 0.01] },
    );
    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, []);

  if (years.length < 2) return null;
  return (
    <nav aria-label="Years" className="fixed right-6 top-1/2 z-20 hidden -translate-y-1/2 flex-col gap-2 xl:flex" data-print-hide data-testid="story-years">
      {years.map((year) => (
        <a
          key={year}
          href={`#year-${year}`}
          aria-current={active === year ? "true" : undefined}
          className={cn("rounded-full px-2.5 py-1 font-mono text-xs transition-colors", active === year ? "bg-primary text-primary-foreground" : "text-subtle-foreground hover:text-foreground")}
        >
          {year}
        </a>
      ))}
    </nav>
  );
}
