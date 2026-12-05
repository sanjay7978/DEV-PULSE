"use client";

import { useEffect, useState } from "react";
import { flushSync } from "react-dom";

/**
 * Parts of the report mount only when they are needed (unopened tabs, the
 * constellation's SVG fallback). Printing needs all of them, so this event
 * and the browser's print signals switch them on for good.
 */
export const PRINT_ALL_EVENT = "devpulse:print-all";

/** Mounts everything, then waits two frames so the browser has laid it out. */
export function preparePrint(): Promise<void> {
  window.dispatchEvent(new Event(PRINT_ALL_EVENT));
  return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
}

/** True once the page is about to print (Print button, Ctrl/Cmd+P, or print media). */
export function usePrintAll(): boolean {
  const [all, setAll] = useState(false);
  useEffect(() => {
    if (all) return;
    // beforeprint is synchronous: the DOM must be complete before it returns.
    const now = () => flushSync(() => setAll(true));
    const later = () => setAll(true);
    const media = window.matchMedia("print");
    const onMedia = (event: MediaQueryListEvent) => {
      if (event.matches) later();
    };
    if (media.matches) later();
    window.addEventListener("beforeprint", now);
    window.addEventListener(PRINT_ALL_EVENT, later);
    media.addEventListener("change", onMedia);
    return () => {
      window.removeEventListener("beforeprint", now);
      window.removeEventListener(PRINT_ALL_EVENT, later);
      media.removeEventListener("change", onMedia);
    };
  }, [all]);
  return all;
}
