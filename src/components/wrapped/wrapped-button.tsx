"use client";

import { Play } from "lucide-react";
import { openWrapped } from "@/lib/wrapped";

/** Opens the Wrapped story mounted on this page. */
export function WrappedButton({ label = "Your year in code" }: { label?: string }) {
  return (
    <button
      type="button"
      onClick={openWrapped}
      className="group relative inline-flex h-8 items-center gap-2 overflow-hidden rounded-full bg-night pl-1 pr-3.5 text-xs font-semibold text-night-foreground shadow-[0_0_24px_-8px_var(--star-2)] transition-transform hover:scale-[1.03] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      data-print-hide
      data-testid="wrapped-button"
    >
      <span
        aria-hidden="true"
        className="grid size-6 place-items-center rounded-full text-night"
        style={{ background: "linear-gradient(135deg, var(--star-1), var(--star-2) 50%, var(--star-5))" }}
      >
        <Play className="size-3 translate-x-px fill-current" />
      </span>
      {label}
    </button>
  );
}
