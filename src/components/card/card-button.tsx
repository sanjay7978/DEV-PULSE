"use client";

import { WalletCards } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { openCard } from "@/lib/dev-card";

/** Opens the developer card reveal mounted on this page. */
export function CardButton({ label = "Your dev card" }: { label?: string }) {
  return (
    <button type="button" onClick={openCard} className={buttonVariants({ variant: "outline", size: "sm" })} data-print-hide data-testid="card-button">
      <WalletCards aria-hidden="true" className="size-4 text-[var(--star-3)]" />
      {label}
    </button>
  );
}
