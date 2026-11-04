"use client";

import { ArrowUp } from "lucide-react";
import { useEffect, useState } from "react";

/** A small "back to top" button once the page has been scrolled a long way. */
export function BackToTop() {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const onScroll = () => setShown(window.scrollY > 1_200);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  if (!shown) return null;
  return (
    <button
      type="button"
      onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
      aria-label="Back to top"
      data-print-hide
      className="rise-in fixed bottom-[9.5rem] right-4 z-40 lg:bottom-6 lg:right-6 grid size-10 place-items-center rounded-full border border-border bg-card text-muted-foreground shadow-lg transition-colors hover:text-foreground"
    >
      <ArrowUp aria-hidden="true" className="size-4" />
    </button>
  );
}
