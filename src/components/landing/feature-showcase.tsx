"use client";

import { ArrowRight, Lock } from "lucide-react";
import Link from "next/link";
import { useId, useRef, useState } from "react";
import { usePauseOffscreen } from "@/components/motion/use-pause-offscreen";
import { FeatureGlyph } from "@/components/shell/feature-icons";
import { runReportAction } from "@/components/shell/run-feature";
import { type Feature, FEATURE_SECTIONS, type FeatureSection, featuresInSection } from "@/lib/features";
import { cn } from "@/lib/utils";

/* Tiny live previews: CSS and SVG only, so they show (still) without JS. */

function SkyPreview() {
  const stars = [
    [30, 40, 3],
    [80, 22, 2],
    [130, 60, 4],
    [190, 30, 2.5],
    [240, 70, 3.5],
    [60, 95, 2],
    [160, 105, 3],
    [215, 120, 2],
    [110, 130, 2.5],
    [270, 30, 2],
  ];
  const links = [
    [0, 2],
    [2, 4],
    [2, 6],
    [6, 8],
    [4, 7],
    [1, 3],
  ];
  const tints = ["var(--star-1)", "var(--star-2)", "var(--star-5)", "var(--star-3)"];
  return (
    <svg viewBox="0 0 300 150" className="h-full w-full">
      {links.map(([a, b], index) => (
        <line
          key={index}
          x1={stars[a][0]}
          y1={stars[a][1]}
          x2={stars[b][0]}
          y2={stars[b][1]}
          stroke="var(--star-2)"
          strokeOpacity="0.35"
          strokeWidth="1"
          className="dash-flow"
          strokeDasharray="4 4"
        />
      ))}
      {stars.map(([x, y, r], index) => (
        <g key={index}>
          <circle cx={x} cy={y} r={r * 3} fill={tints[index % 4]} opacity="0.12" />
          <circle cx={x} cy={y} r={r} fill={tints[index % 4]} className="twinkle-soft" style={{ animationDelay: `${index * 320}ms` }} />
        </g>
      ))}
    </svg>
  );
}

function CodePreview() {
  const lines = ['"dependencies": {', '  "next": "15.5.0",', '  "react": "19.0.0",', '  "vitest": "3.2.0",', "},", '"scripts": { "test": "vitest run" }'];
  return (
    <pre className="relative h-full overflow-hidden rounded-lg border border-[var(--night-border)] bg-[var(--night)] p-3 font-mono text-[11px] leading-5 text-[var(--night-muted)]">
      <span aria-hidden="true" className="scan-line absolute inset-x-0 h-5 bg-[color-mix(in_oklab,var(--star-1)_14%,transparent)] shadow-[inset_2px_0_0_var(--star-1)]" />
      {lines.map((line, index) => (
        <span key={index} className="relative block">
          <span className="mr-3 select-none text-[var(--night-border)]">{index + 12}</span>
          <span className={index === 2 ? "text-[var(--star-1)]" : undefined}>{line}</span>
        </span>
      ))}
    </pre>
  );
}

function VennPreview() {
  return (
    <svg viewBox="0 0 160 120" className="h-full w-full">
      <g className="spin-slow" style={{ transformOrigin: "80px 64px" }}>
        <circle cx="80" cy="46" r="34" fill="var(--star-3)" fillOpacity="0.1" stroke="var(--star-3)" strokeOpacity="0.7" />
        <circle cx="62" cy="76" r="34" fill="var(--star-5)" fillOpacity="0.1" stroke="var(--star-5)" strokeOpacity="0.7" />
        <circle cx="98" cy="76" r="34" fill="var(--star-2)" fillOpacity="0.1" stroke="var(--star-2)" strokeOpacity="0.7" />
      </g>
      <circle cx="80" cy="66" r="4" fill="var(--star-1)" className="twinkle-soft" />
    </svg>
  );
}

function HeatPreview() {
  return (
    <div className="grid h-full grid-flow-col grid-rows-[repeat(7,12px)] content-center justify-center gap-[3px]">
      {Array.from({ length: 7 * 16 }, (_, index) => {
        const level = (index * 7919) % 11 < 4 ? 0 : ((index * 31) % 4) + 1;
        return (
          <span
            key={index}
            className="cell-pop size-3 rounded-[2px]"
            style={{
              background: `var(--contrib-${level})`,
              animationDelay: `${(index % 16) * 40 + Math.floor(index / 16) * 15}ms`,
            }}
          />
        );
      })}
    </div>
  );
}

function OrbPreview() {
  return (
    <div className="relative grid h-full place-items-center">
      {[0, 1, 2].map((ring) => (
        <span key={ring} className="ring-pulse absolute size-16 rounded-full border border-[var(--star-4)]" style={{ animationDelay: `${ring * 700}ms` }} />
      ))}
      <span className="size-12 rounded-full bg-[radial-gradient(circle_at_35%_30%,var(--star-3),var(--star-4)_55%,var(--star-5))] shadow-[0_0_30px_var(--star-4)]" />
    </div>
  );
}

function XrayPreview() {
  const boxes = [
    { x: 10, y: 10, label: "client" },
    { x: 110, y: 10, label: "server" },
    { x: 10, y: 70, label: "ai" },
    { x: 110, y: 70, label: "data" },
  ];
  return (
    <svg viewBox="0 0 200 110" className="h-full w-full font-mono">
      {[
        [0, 1],
        [1, 3],
        [1, 2],
      ].map(([a, b], index) => (
        <line
          key={index}
          x1={boxes[a].x + 40}
          y1={boxes[a].y + 15}
          x2={boxes[b].x + 40}
          y2={boxes[b].y + 15}
          stroke="var(--star-5)"
          strokeOpacity="0.6"
          strokeDasharray="3 3"
          className="dash-flow"
        />
      ))}
      {boxes.map((box) => (
        <g key={box.label}>
          <rect x={box.x} y={box.y} width="80" height="30" rx="6" fill="var(--night)" stroke="var(--night-border)" />
          <text x={box.x + 40} y={box.y + 19} textAnchor="middle" fontSize="10" fill="var(--night-foreground)">
            {box.label}/
          </text>
        </g>
      ))}
    </svg>
  );
}

const PREVIEWS: Record<string, () => React.ReactNode> = {
  constellation: SkyPreview,
  proofs: CodePreview,
  "three-way": VennPreview,
  wrapped: HeatPreview,
  "mock-interview": OrbPreview,
  xray: XrayPreview,
};

/** The feature each section opens on: the one with the strongest picture. */
const LEAD: Record<FeatureSection, string> = {
  understand: "proofs",
  share: "card",
  hire: "three-way",
};

function Row({ feature, signedIn, active, onPreview }: { feature: Feature; signedIn: boolean; active: boolean; onPreview: () => void }) {
  const locked = feature.requiresAuth && !signedIn;
  const body = (
    <>
      <FeatureGlyph icon={feature.icon} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-sm font-semibold">
          {feature.label}
          {locked && <Lock aria-label="Sign in to use" className="size-3 text-subtle-foreground" />}
        </span>
        <span className="mt-0.5 block text-sm leading-snug text-muted-foreground">{feature.description}</span>
      </span>
      <ArrowRight
        aria-hidden="true"
        className={cn("mt-1 size-4 shrink-0 text-subtle-foreground transition-[transform,color]", active && "translate-x-0.5 text-foreground")}
      />
    </>
  );
  const className = cn("flex w-full items-start gap-3 rounded-lg px-3 py-3 text-left transition-colors", active ? "bg-muted" : "hover:bg-muted/60");
  return (
    <li onPointerEnter={onPreview} onFocus={onPreview}>
      {feature.kind === "page" ? (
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

function Panel({
  section,
  signedIn,
  extras,
  hidden,
  labelledBy,
  id,
}: {
  section: FeatureSection;
  signedIn: boolean;
  extras: Partial<Record<string, React.ReactNode>>;
  hidden: boolean;
  labelledBy: string;
  id: string;
}) {
  // Report tools first (they open on the sample below), then the pages.
  const features = [...featuresInSection(section)].sort((a, b) => Number(a.kind === "page") - Number(b.kind === "page"));
  const [preview, setPreview] = useState(LEAD[section]);
  const node = extras[preview] ?? PREVIEWS[preview]?.() ?? extras[LEAD[section]] ?? PREVIEWS[LEAD[section]]?.();
  const label = features.find((feature) => feature.id === preview)?.label;
  return (
    <div role="tabpanel" id={id} aria-labelledby={labelledBy} hidden={hidden} className="grid gap-6 lg:grid-cols-[1.1fr_1fr] lg:gap-10">
      <div
        aria-hidden="true"
        className="relative flex min-h-64 items-center justify-center overflow-hidden rounded-xl border border-night-border bg-night p-4 text-night-foreground sm:min-h-80 lg:sticky lg:top-24 lg:self-start"
      >
        <div key={preview} className="preview-in flex h-56 w-full items-center justify-center sm:h-72 [&>pre]:h-auto [&>pre]:w-full [&>pre]:max-w-md [&>pre]:text-[13px] [&>pre]:leading-6">
          {node}
        </div>
        {label && <span className="absolute bottom-3 left-4 font-mono text-xs text-night-muted">{label}</span>}
      </div>
      <ul className="space-y-0.5">
        {features.map((feature) => (
          <Row key={feature.id} feature={feature} signedIn={signedIn} active={preview === feature.id} onPreview={() => setPreview(feature.id)} />
        ))}
      </ul>
    </div>
  );
}

/**
 * Every tool, in three sections (Understand, Share, Get hired). Each tab is a
 * list on the right and one large live preview on the left that follows the
 * row under the pointer or focus. Report tools open on the sample report below.
 * `extras` are previews rendered on the server (the sample's card, README card
 * and medallions), by feature id. All panels stay mounted, so links work without JS.
 */
export function FeatureShowcase({ signedIn, extras = {} }: { signedIn: boolean; extras?: Partial<Record<string, React.ReactNode>> }) {
  const ref = useRef<HTMLDivElement>(null);
  usePauseOffscreen(ref);
  const [tab, setTab] = useState<FeatureSection>("understand");
  const base = useId();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const select = (index: number) => {
    const next = FEATURE_SECTIONS[(index + FEATURE_SECTIONS.length) % FEATURE_SECTIONS.length];
    setTab(next.id);
    tabRefs.current[FEATURE_SECTIONS.indexOf(next)]?.focus();
  };

  return (
    <div ref={ref} data-testid="feature-bento">
      <div role="tablist" aria-label="Features" className="flex gap-1 overflow-x-auto border-b border-border">
        {FEATURE_SECTIONS.map((section, index) => {
          const selected = section.id === tab;
          return (
            <button
              key={section.id}
              ref={(element) => {
                tabRefs.current[index] = element;
              }}
              type="button"
              role="tab"
              id={`${base}-tab-${section.id}`}
              aria-selected={selected}
              aria-controls={`${base}-panel-${section.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setTab(section.id)}
              onKeyDown={(event) => {
                if (event.key === "ArrowRight") {
                  event.preventDefault();
                  select(index + 1);
                }
                if (event.key === "ArrowLeft") {
                  event.preventDefault();
                  select(index - 1);
                }
              }}
              className={cn(
                "relative -mb-px shrink-0 border-b-2 px-4 pb-3 pt-1 text-left transition-colors",
                selected ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              <span className="block text-base font-semibold">{section.label}</span>
              <span className="hidden text-xs text-muted-foreground sm:block">{featuresInSection(section.id).length} tools</span>
            </button>
          );
        })}
      </div>
      <p className="mt-5 text-muted-foreground">{FEATURE_SECTIONS.find((section) => section.id === tab)?.description}</p>
      <div className="mt-6">
        {FEATURE_SECTIONS.map((section) => (
          <Panel
            key={section.id}
            id={`${base}-panel-${section.id}`}
            labelledBy={`${base}-tab-${section.id}`}
            section={section.id}
            signedIn={signedIn}
            extras={extras}
            hidden={section.id !== tab}
          />
        ))}
      </div>
    </div>
  );
}
