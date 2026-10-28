"use client";

import { Code2 } from "lucide-react";
import { createContext, useContext } from "react";
import { allowedClaim, claimKey, claimLabel, claimsForRepo, parseClaim, type ProofClaim, reposForTechnology } from "@/lib/proof";
import type { AnalysisResult } from "@/lib/schemas";
import { cn } from "@/lib/utils";

/**
 * Lets any part of the report open the "Show me the code" drawer. The
 * provider holds the report so a button can work out which proofs exist
 * (only claims the report makes); without a provider, or on the static
 * landing demo, buttons render nothing.
 */

export const OPEN_PROOF_EVENT = "devpulse:open-proof";

export interface ProofItem {
  repo: string;
  /** Claim key: "tech:React", "tests", "ci", "types" or "containers". */
  claim: string;
}

export interface OpenProofDetail {
  title: string;
  items: ProofItem[];
  index: number;
}

type ProofReport = Pick<AnalysisResult, "projects" | "scoring" | "profile">;
const ProofContext = createContext<ProofReport | null>(null);

export function ProofProvider({ report, children }: { report: ProofReport | null; children: React.ReactNode }) {
  return <ProofContext.Provider value={report}>{children}</ProofContext.Provider>;
}

export function useProofReport(): ProofReport | null {
  return useContext(ProofContext);
}

export function openProof(detail: OpenProofDetail) {
  window.dispatchEvent(new CustomEvent<OpenProofDetail>(OPEN_PROOF_EVENT, { detail }));
}

/** What a button proves: a technology (across repos), one claim in one repo, or everything about a repo. */
export type ProofTarget = { technology: string } | { repo: string; claim: ProofClaim } | { repo: string };

export function proofItems(report: ProofReport, target: ProofTarget): { title: string; items: ProofItem[] } {
  if ("technology" in target) {
    return { title: target.technology, items: reposForTechnology(report, target.technology).map((repo) => ({ repo, claim: `tech:${target.technology}` })) };
  }
  if ("claim" in target) {
    return { title: `${claimLabel(target.claim)} in ${target.repo}`, items: allowedClaim(report, target.repo, target.claim) ? [{ repo: target.repo, claim: claimKey(target.claim) }] : [] };
  }
  return { title: target.repo, items: claimsForRepo(report, target.repo).map((claim) => ({ repo: target.repo, claim: claimKey(claim) })) };
}

export function itemLabel(item: ProofItem, items: ProofItem[]): string {
  const sameClaim = items.every((other) => other.claim === item.claim);
  const claim = parseClaim(item.claim);
  return sameClaim ? item.repo : claim ? claimLabel(claim) : item.claim;
}

/** The `</>` trigger. Renders nothing when there's nothing to prove or proofs are off. */
export function ProofButton({ target, variant = "icon", className, label }: { target: ProofTarget; variant?: "icon" | "button"; className?: string; label?: string }) {
  const report = useContext(ProofContext);
  if (!report) return null;
  const { title, items } = proofItems(report, target);
  if (items.length === 0) return null;
  const open = () => openProof({ title, items, index: 0 });
  const name = label ?? ("technology" in target || "claim" in target ? `Show the code that proves ${title}` : `Show the code in ${title}`);

  if (variant === "button") {
    return (
      <button
        type="button"
        onClick={open}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:border-primary hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
          className,
        )}
        data-print-hide
        data-testid="proof-button"
      >
        <Code2 aria-hidden="true" className="size-3.5" />
        {label ?? "Show me the code"}
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={open}
      aria-label={name}
      title={name}
      className={cn(
        "inline-grid size-5 shrink-0 place-items-center rounded text-subtle-foreground transition-colors hover:bg-primary-soft hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
        className,
      )}
      data-print-hide
      data-testid="proof-button"
    >
      <Code2 aria-hidden="true" className="size-3.5" />
    </button>
  );
}
