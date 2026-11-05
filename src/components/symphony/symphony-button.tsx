"use client";

import { Music } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { openSymphony } from "@/lib/symphony";

/** Opens the Code symphony player mounted on this page. */
export function SymphonyButton({ label = "Play my year" }: { label?: string }) {
  return (
    <button type="button" onClick={openSymphony} className={buttonVariants({ variant: "outline", size: "sm" })} data-print-hide data-testid="symphony-button">
      <Music aria-hidden="true" className="size-4 text-[var(--star-1)]" />
      {label}
    </button>
  );
}
