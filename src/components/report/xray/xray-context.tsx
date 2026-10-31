"use client";

import { ScanLine } from "lucide-react";
import { cn } from "@/lib/utils";
import { useProofReport } from "../proof/proof-context";

/** Window event that opens the Repo X-ray for one repo. */
export const OPEN_XRAY_EVENT = "devpulse:open-xray";

export function openXray(repo: string): void {
  window.dispatchEvent(new CustomEvent<string>(OPEN_XRAY_EVENT, { detail: repo }));
}

/**
 * Opens a repo's X-ray. Needs a stored report (it shares the proof drawer's
 * provider), so it renders nothing on the static landing demo.
 */
export function XrayButton({ repo, className, compact = false }: { repo: string; className?: string; compact?: boolean }) {
  const report = useProofReport();
  if (!report || !report.projects.some((project) => project.name === repo)) return null;
  return (
    <button
      type="button"
      onClick={() => openXray(repo)}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:border-primary hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        className,
      )}
      aria-label={`X-ray ${repo}: its architecture as a diagram`}
      data-print-hide
      data-testid="xray-button"
    >
      <ScanLine aria-hidden="true" className="size-3.5" />
      {compact ? "X-ray" : "X-ray the architecture"}
    </button>
  );
}
