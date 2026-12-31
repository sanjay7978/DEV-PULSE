"use client";

import { ScanLine } from "lucide-react";
import { xrayProjects } from "@/lib/own-projects";
import { cn } from "@/lib/utils";
import { useProofReport } from "../proof/proof-context";

/** Window event that opens the Repo X-ray for one repo. */
export const OPEN_XRAY_EVENT = "devpulse:open-xray";

/** Opens one repo's X-ray, or the profile's main project when no repo is named. */
export function openXray(repo: string | null = null): void {
  window.dispatchEvent(new CustomEvent<string | null>(OPEN_XRAY_EVENT, { detail: repo }));
}

const SHORTCUTS = 3;

/** The Overview's way in: the main projects, each a click from its diagram. */
export function XrayShortcuts() {
  const report = useProofReport();
  const projects = report ? xrayProjects(report).slice(0, SHORTCUTS) : [];
  if (projects.length === 0) return null;
  return (
    <div className="mt-6 flex flex-wrap items-center gap-2" data-print-hide data-testid="xray-shortcuts">
      <span className="text-xs text-subtle-foreground">See how it&apos;s built</span>
      {projects.map((repo) => (
        <XrayButton key={repo} repo={repo} label={`X-ray ${repo}`} />
      ))}
    </div>
  );
}

/**
 * Opens a repo's X-ray. Needs a stored report (it shares the proof drawer's
 * provider), so it renders nothing on the static landing demo.
 */
export function XrayButton({ repo, className, compact = false, label }: { repo: string; className?: string; compact?: boolean; label?: string }) {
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
      <span className="[overflow-wrap:anywhere]">{label ?? (compact ? "X-ray" : "X-ray the architecture")}</span>
    </button>
  );
}
