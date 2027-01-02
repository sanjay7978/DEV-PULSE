"use client";

import { Play } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { openWrapped } from "@/lib/wrapped";

/** Plays the year's slides, mounted on the same page. */
export function WrappedButton({ label }: { label: string }) {
  return (
    <button type="button" onClick={openWrapped} className={buttonVariants({ variant: "outline", size: "sm" })} data-print-hide data-testid="wrapped-button">
      <Play aria-hidden="true" className="size-3.5 fill-current text-[var(--star-3)]" />
      {label}
    </button>
  );
}
