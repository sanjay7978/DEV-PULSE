"use client";

import { Play } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { openWrapped } from "@/lib/wrapped";

/** Opens the Wrapped story mounted on this page. */
export function WrappedButton({ label = "Your year in code" }: { label?: string }) {
  return (
    <button type="button" onClick={openWrapped} className={buttonVariants({ variant: "outline", size: "sm" })} data-print-hide data-testid="wrapped-button">
      <Play aria-hidden="true" className="size-3.5 fill-current text-[var(--star-3)]" />
      {label}
    </button>
  );
}
