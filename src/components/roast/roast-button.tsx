"use client";

import { Flame } from "lucide-react";
import { openRoast } from "@/lib/roast";

/** Opens the Roast or toast dialog mounted on this page. */
export function RoastButton({ label = "Roast me" }: { label?: string }) {
  return (
    <button
      type="button"
      onClick={() => openRoast("roast")}
      className="group relative inline-flex h-8 items-center gap-2 overflow-hidden rounded-full border border-border bg-card pl-1 pr-3.5 text-xs font-semibold text-foreground transition-transform hover:scale-[1.03] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      data-print-hide
      data-testid="roast-button"
    >
      <span aria-hidden="true" className="grid size-6 place-items-center rounded-full text-night" style={{ background: "linear-gradient(135deg, var(--star-3), var(--star-4))" }}>
        <Flame className="size-3 roast-flicker" />
      </span>
      {label}
    </button>
  );
}
