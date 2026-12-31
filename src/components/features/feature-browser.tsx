"use client";

import { ArrowRight, Lock } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { FeatureGlyph } from "@/components/shell/feature-icons";
import { runReportAction } from "@/components/shell/run-feature";
import type { Feature } from "@/lib/features";
import { cn } from "@/lib/utils";
import { FEATURE_PREVIEWS, hasPreview } from "./feature-previews";

export interface FeatureGroup {
  title: string;
  hint?: string;
  features: Feature[];
}

interface FeatureBrowserProps {
  /** One flat list (the landing panel) ... */
  features?: Feature[];
  /** ... or titled groups (the launcher). */
  groups?: FeatureGroup[];
  signedIn: boolean;
  /** The sample report is on this page: tools that work on it (`sampleTab`) open there instead of asking to sign in. */
  sample?: boolean;
  /** Previews rendered on the server, by feature id. They win over the schematics. */
  extras?: Partial<Record<string, ReactNode>>;
  /** The feature previewed until a row is hovered or focused. */
  lead: string;
  /** Replaces the default row action (link or report action). */
  onRun?: (feature: Feature) => void;
  /** `showcase`: preview on the left, always visible. `compact`: list with a preview pane from `lg:` up (the launcher). */
  variant?: "showcase" | "compact";
}

function Row({ feature, signedIn, sample, active, onPreview, onRun, compact }: { feature: Feature; signedIn: boolean; sample: boolean; active: boolean; onPreview: () => void; onRun?: (feature: Feature) => void; compact: boolean }) {
  const sampleTab = sample && !signedIn ? feature.sampleTab : undefined;
  const locked = feature.requiresAuth && !signedIn && !sampleTab;
  const body = (
    <>
      <FeatureGlyph icon={feature.icon} />
      <span className="min-w-0 flex-1">
        <span className={cn("flex items-center gap-1.5 font-semibold", compact ? "text-sm font-medium" : "text-sm")}>
          {feature.label}
          {locked && <Lock aria-label="Sign in to use" className="size-3 text-subtle-foreground" />}
        </span>
        <span className={cn("mt-0.5 block leading-snug text-muted-foreground", compact ? "text-xs" : "text-sm")}>{feature.description}</span>
      </span>
      <ArrowRight aria-hidden="true" className={cn("mt-1 size-4 shrink-0 text-subtle-foreground transition-[transform,color]", active && "translate-x-0.5 text-foreground")} />
    </>
  );
  const className = cn("flex w-full items-start gap-3 rounded-lg text-left transition-colors", compact ? "p-2.5" : "px-3 py-3", active ? "bg-muted" : "hover:bg-muted/60");
  return (
    <li onPointerEnter={onPreview} onFocus={onPreview}>
      {onRun ? (
        <button type="button" className={className} onClick={() => onRun(feature)}>
          {body}
        </button>
      ) : sampleTab ? (
        <button type="button" className={className} onClick={() => runReportAction({ type: "tab", tab: sampleTab })}>
          {body}
        </button>
      ) : feature.kind === "page" ? (
        <Link href={locked ? "/api/auth/login" : feature.href} className={className}>
          {body}
        </Link>
      ) : (
        <button type="button" className={className} onClick={() => runReportAction(feature.action)}>
          {body}
        </button>
      )}
    </li>
  );
}

/** A feature list with one large preview that follows the row under the pointer or focus. */
export function FeatureBrowser({ features, groups, signedIn, sample = false, extras = {}, lead, onRun, variant = "showcase" }: FeatureBrowserProps) {
  const compact = variant === "compact";
  const all = groups ? groups.flatMap((group) => group.features) : (features ?? []);
  const [preview, setPreview] = useState(lead);
  const previewable = (id: string) => id in extras || hasPreview(id);
  const node = extras[preview] ?? FEATURE_PREVIEWS[preview]?.();
  const label = all.find((feature) => feature.id === preview)?.label;

  const rows = (list: Feature[]) =>
    list.map((feature) => (
      <Row
        key={feature.id}
        feature={feature}
        signedIn={signedIn}
        sample={sample}
        active={preview === feature.id}
        onPreview={() => previewable(feature.id) && setPreview(feature.id)}
        onRun={onRun}
        compact={compact}
      />
    ));

  const pane = (
    <div
      aria-hidden="true"
      className={cn(
        "relative items-center justify-center overflow-hidden rounded-xl border border-night-border bg-night p-4 text-night-foreground",
        compact ? "hidden min-h-64 lg:flex lg:self-start" : "flex min-h-64 sm:min-h-80 lg:sticky lg:top-24 lg:self-start",
      )}
    >
      <div key={preview} className={cn("preview-in flex w-full items-center justify-center [&>pre]:h-auto [&>pre]:w-full [&>pre]:max-w-md [&>pre]:text-[13px] [&>pre]:leading-6", compact ? "h-48" : "h-56 sm:h-72")}>
        {node}
      </div>
      {label && <span className="absolute bottom-3 left-4 font-mono text-xs text-night-muted">{label}</span>}
    </div>
  );

  const list = groups ? (
    <div className="space-y-6">
      {groups.map((group) => (
        <section key={group.title} aria-label={group.title}>
          <p className="mb-2.5 flex items-baseline gap-2 text-sm font-semibold">
            {group.title}
            {group.hint && <span className="text-xs font-normal text-subtle-foreground">{group.hint}</span>}
          </p>
          <ul className="grid gap-1 sm:grid-cols-2">{rows(group.features)}</ul>
        </section>
      ))}
    </div>
  ) : (
    <ul className="space-y-0.5">{rows(all)}</ul>
  );

  if (compact) {
    return (
      <div className="grid gap-5 lg:grid-cols-[1fr_17rem]">
        <div className="thin-scroll max-h-[calc(88vh-6rem)] overflow-y-auto pr-1">{list}</div>
        {pane}
      </div>
    );
  }
  return (
    <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr] lg:gap-10">
      {pane}
      {list}
    </div>
  );
}
