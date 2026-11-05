"use client";

import { Music } from "lucide-react";
import { openSymphony } from "@/lib/symphony";

/** Opens the Code symphony player mounted on this page. */
export function SymphonyButton({ label = "Play my year" }: { label?: string }) {
  return (
    <button
      type="button"
      onClick={openSymphony}
      className="group relative inline-flex h-8 items-center gap-2 overflow-hidden rounded-full border border-border bg-card pl-1 pr-3.5 text-xs font-semibold text-foreground transition-transform hover:scale-[1.03] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      data-print-hide
      data-testid="symphony-button"
    >
      <span aria-hidden="true" className="grid size-6 place-items-center rounded-full text-night" style={{ background: "linear-gradient(135deg, var(--contrib-2), var(--contrib-4))" }}>
        <Music className="size-3" />
      </span>
      {label}
    </button>
  );
}
