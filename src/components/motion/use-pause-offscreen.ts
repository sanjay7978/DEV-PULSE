"use client";

import { useEffect } from "react";

/** Marks an element `data-offscreen="true"` while it's out of view, which pauses every CSS animation inside it (see globals.css). */
export function usePauseOffscreen(ref: React.RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => {
      element.dataset.offscreen = entry.isIntersecting ? "false" : "true";
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
}
