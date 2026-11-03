"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { FeatureGlyph } from "@/components/shell/feature-icons";
import { runReportAction } from "@/components/shell/run-feature";
import { type Feature, FEATURES } from "@/lib/features";
import { cn } from "@/lib/utils";

const ORDER = ["constellation", "proofs", "xray", "wrapped", "three-way", "mock-interview", "job-fit", "chat"];
/** Wide tiles, so every row of the 4-column grid is full. */
const WIDE = new Set(["constellation", "proofs", "job-fit", "chat"]);

/** A GitHub "Box": a header row with the name and a visibility label, a live preview, and what it does. */
function Tile({ feature, signedIn, preview }: { feature: Feature; signedIn: boolean; preview?: React.ReactNode }) {
  const locked = feature.requiresAuth && !signedIn;
  const body = (
    <>
      <span className="flex items-center gap-2.5 border-b border-border bg-muted/40 px-3 py-2">
        <FeatureGlyph icon={feature.icon} className="size-6 rounded" iconClassName="size-3.5" />
        <span className="truncate text-sm font-semibold group-hover:text-accent group-hover:underline">{feature.label}</span>
        {feature.kind === "report" && (
          <span className="ml-auto shrink-0 rounded-full border border-border px-2 py-px text-[11px] text-muted-foreground">{feature.requiresAuth ? "Sign in" : "Public"}</span>
        )}
      </span>
      {preview && <span className="block h-40 overflow-hidden px-3 py-3">{preview}</span>}
      <span className="mt-auto flex items-end gap-3 border-t border-border px-3 py-2.5">
        <span className="flex-1 text-sm leading-snug text-muted-foreground">{feature.description}</span>
        <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-subtle-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-accent" />
      </span>
    </>
  );
  const className = "group flex h-full w-full flex-col overflow-hidden rounded-md border border-border bg-card text-left transition-colors hover:border-border-strong";
  if (feature.kind === "page") {
    return (
      <Link href={locked ? "/api/auth/login" : feature.href} className={className}>
        {body}
      </Link>
    );
  }
  return (
    <button type="button" className={className} onClick={() => runReportAction(feature.action)}>
      {body}
    </button>
  );
}

/** Every feature, as a grid of GitHub-style boxes. Report features open on the sample report below. */
export function Bento({ signedIn, previews }: { signedIn: boolean; previews: Partial<Record<string, React.ReactNode>> }) {
  const report = FEATURES.filter((feature) => feature.kind === "report").sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id));
  const pages = FEATURES.filter((feature) => feature.kind === "page" && feature.group === "workspace");
  return (
    <div className="space-y-4">
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="feature-bento">
        {report.map((feature) => (
          <li key={feature.id} className={cn(WIDE.has(feature.id) && "lg:col-span-2")}>
            <Tile feature={feature} signedIn={signedIn} preview={previews[feature.id]} />
          </li>
        ))}
      </ul>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {pages.map((feature) => (
          <li key={feature.id}>
            <Tile feature={feature} signedIn={signedIn} />
          </li>
        ))}
      </ul>
    </div>
  );
}
