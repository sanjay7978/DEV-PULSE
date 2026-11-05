"use client";

import { ArrowUpRight, Lock } from "lucide-react";
import Link from "next/link";
import { useRef } from "react";
import { usePauseOffscreen } from "@/components/motion/use-pause-offscreen";
import { Spotlight } from "@/components/motion/spotlight";
import { FeatureGlyph } from "@/components/shell/feature-icons";
import { runReportAction } from "@/components/shell/run-feature";
import { type Feature, FEATURES } from "@/lib/features";
import { cn } from "@/lib/utils";

/* Tiny live previews: CSS and SVG only, so they show (still) without JS. */

function SkyPreview() {
  const stars = [
    [30, 40, 3], [80, 22, 2], [130, 60, 4], [190, 30, 2.5], [240, 70, 3.5], [60, 95, 2], [160, 105, 3], [215, 120, 2], [110, 130, 2.5], [270, 30, 2],
  ];
  const links = [[0, 2], [2, 4], [2, 6], [6, 8], [4, 7], [1, 3]];
  const tints = ["var(--star-1)", "var(--star-2)", "var(--star-5)", "var(--star-3)"];
  return (
    <svg viewBox="0 0 300 150" className="h-full w-full">
      {links.map(([a, b], index) => (
        <line key={index} x1={stars[a][0]} y1={stars[a][1]} x2={stars[b][0]} y2={stars[b][1]} stroke="var(--star-2)" strokeOpacity="0.35" strokeWidth="1" className="dash-flow" strokeDasharray="4 4" />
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
        return <span key={index} className="cell-pop size-3 rounded-[2px]" style={{ background: `var(--contrib-${level})`, animationDelay: `${(index % 16) * 40 + Math.floor(index / 16) * 15}ms` }} />;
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
      {[[0, 1], [1, 3], [1, 2]].map(([a, b], index) => (
        <line key={index} x1={boxes[a].x + 40} y1={boxes[a].y + 15} x2={boxes[b].x + 40} y2={boxes[b].y + 15} stroke="var(--star-5)" strokeOpacity="0.6" strokeDasharray="3 3" className="dash-flow" />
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

const PREVIEWS: Record<string, { node: () => React.ReactNode; span: string }> = {
  constellation: { node: SkyPreview, span: "sm:col-span-2" },
  proofs: { node: CodePreview, span: "sm:col-span-2" },
  "three-way": { node: VennPreview, span: "" },
  wrapped: { node: HeatPreview, span: "" },
  "mock-interview": { node: OrbPreview, span: "" },
  xray: { node: XrayPreview, span: "" },
};

/** Tiles without a preview that still get a wider slot, so the grid ends on a full row. */
const WIDE = new Set<string>();

function Tile({ feature, signedIn, extra }: { feature: Feature; signedIn: boolean; extra?: React.ReactNode }) {
  const preview = extra ? { node: () => extra, span: "sm:col-span-2" } : PREVIEWS[feature.id];
  const locked = feature.requiresAuth && !signedIn;
  const body = (
    <>
      {preview && <div className={cn("mb-4 min-h-36 flex-1 overflow-hidden rounded-lg bg-[var(--night)]/70 p-2", extra && "min-h-60")}>{preview.node()}</div>}
      <div className="flex items-start gap-3">
        <FeatureGlyph icon={feature.icon} />
        <div className="min-w-0 flex-1">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold">
            {feature.label}
            {locked && <Lock aria-label="Sign in to use" className="size-3 text-subtle-foreground" />}
          </h3>
          <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">{feature.description}</p>
        </div>
        <ArrowUpRight aria-hidden="true" className="size-4 shrink-0 text-subtle-foreground transition-all group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-foreground" />
      </div>
    </>
  );
  const className = "group flex h-full w-full flex-col rounded-2xl border border-border bg-card/90 p-4 text-left transition-[border-color,transform] duration-300 hover:-translate-y-1 hover:border-border-strong";
  return (
    <Spotlight as="li" className={cn("rounded-2xl", preview?.span, WIDE.has(feature.id) && "sm:col-span-1 lg:col-span-2")}>
      {feature.kind === "page" ? (
        <Link href={locked ? "/api/auth/login" : feature.href} className={className}>
          {body}
        </Link>
      ) : (
        <button type="button" className={className} onClick={() => runReportAction(feature.action)}>
          {body}
        </button>
      )}
    </Spotlight>
  );
}

/** Every feature, as a bento grid. Report features open on the sample report below. */
/** `extras` are wide previews rendered on the server (the sample's card and medallions), by feature id. */
export function Bento({ signedIn, extras = {} }: { signedIn: boolean; extras?: Partial<Record<string, React.ReactNode>> }) {
  const ref = useRef<HTMLDivElement>(null);
  usePauseOffscreen(ref);
  const order = ["constellation", "proofs", "card", "achievements", "readme", "xray", "wrapped", "symphony", "story", "roast", "three-way", "mock-interview", "job-fit", "chat"];
  const report = FEATURES.filter((feature) => feature.kind === "report").sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  const pages = FEATURES.filter((feature) => feature.kind === "page" && feature.group === "workspace");
  return (
    <div ref={ref} className="space-y-3">
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="feature-bento">
        {report.map((feature) => (
          <Tile key={feature.id} feature={feature} signedIn={signedIn} extra={extras[feature.id]} />
        ))}
      </ul>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {pages.map((feature) => (
          <Tile key={feature.id} feature={feature} signedIn={signedIn} />
        ))}
      </ul>
    </div>
  );
}
