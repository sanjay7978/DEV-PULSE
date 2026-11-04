"use client";

import { openCard } from "@/lib/dev-card";

/** Opens the developer card reveal mounted on this page. */
export function CardButton({ label = "Your dev card" }: { label?: string }) {
  return (
    <button
      type="button"
      onClick={openCard}
      className="group relative inline-flex h-8 items-center gap-2 overflow-hidden rounded-full bg-night pl-1 pr-3.5 text-xs font-semibold text-night-foreground shadow-[0_0_24px_-8px_var(--star-3)] transition-transform hover:scale-[1.03] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      data-print-hide
      data-testid="card-button"
    >
      <span
        aria-hidden="true"
        className="grid size-6 place-items-center rounded-full"
        style={{ background: "linear-gradient(135deg, var(--star-3), var(--star-4) 50%, var(--star-5))" }}
      >
        <span className="size-2.5 rotate-45 rounded-[2px] bg-night" />
      </span>
      {label}
    </button>
  );
}
