"use client";

import { useLayoutEffect, useMemo, useState } from "react";
import { clamp01, easeBack, easeOut, span } from "@/components/wrapped/motion";
import type { ThreeWayRegion, ThreeWayRequirement } from "@/lib/schemas";
import { type Dot, dotLayout, type PlottedRegion, VENN } from "@/lib/three-way-match";
import { prefersReducedMotion } from "@/lib/use-in-view";

const DURATION_MS = 2_600;

export const CIRCLE_COLORS = { job: "var(--star-3)", resume: "var(--star-5)", github: "var(--star-2)" } as const;

export const REGION_COLORS: Record<ThreeWayRegion, string> = {
  proven: "var(--star-1)",
  hidden: "var(--star-2)",
  unbacked: "var(--star-4)",
  gap: "var(--night-foreground)",
  unassessable: "var(--star-other)",
};

export const REGION_LABELS: Record<ThreeWayRegion, string> = {
  proven: "Proven",
  hidden: "Hidden strength",
  unbacked: "Unbacked claim",
  gap: "Gap",
  unassessable: "Can't check",
};

/** The row id a dot scrolls to. */
export const rowId = (key: string) => `tw-${key.replace(/[^a-zA-Z0-9]+/g, "-").toLowerCase()}`;

/** Plays 0 → 1 once on mount (reset before the first paint); reduced motion stays at 1. */
function useProgress(): number {
  const [progress, setProgress] = useState(1);
  useLayoutEffect(() => {
    if (prefersReducedMotion()) return;
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const next = Math.min(1, (now - start) / DURATION_MS);
      setProgress(next);
      if (next < 1) frame = requestAnimationFrame(tick);
    };
    setProgress(0);
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);
  return progress;
}

function focusRow(key: string) {
  const row = document.getElementById(rowId(key));
  if (!row) return;
  row.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "center" });
  row.focus({ preventScroll: true });
  row.dataset.flash = "true";
  window.setTimeout(() => delete row.dataset.flash, 1_600);
}

/**
 * Job, Resume and GitHub as three circles, with every requirement as a dot in
 * its region. A pure function of `progress`: circles draw in, then dots fly
 * out of the job circle and settle. Required requirements are bigger dots.
 */
export function Venn({ requirements }: { requirements: ThreeWayRequirement[] }) {
  const progress = useProgress();
  const dots = useMemo(() => dotLayout(requirements), [requirements]);
  const [active, setActive] = useState<Dot | null>(null);
  const { job, resume, github } = VENN.circles;
  const r = VENN.radius;

  const circle = (center: { x: number; y: number }, color: string, start: number) => {
    const t = easeOut(span(progress, start, start + 0.25));
    return (
      <g style={{ opacity: t, transform: `scale(${0.85 + 0.15 * t})`, transformOrigin: `${center.x}px ${center.y}px`, transformBox: "view-box" }}>
        <circle cx={center.x} cy={center.y} r={r} fill={color} fillOpacity={0.08} />
        <circle cx={center.x} cy={center.y} r={r} fill="none" stroke={color} strokeOpacity={0.75} strokeWidth={1.5} pathLength={1} strokeDasharray="1" strokeDashoffset={1 - t} />
      </g>
    );
  };

  const counts = (region: PlottedRegion) => dots.filter((dot) => dot.region === region).length;
  const summary = `Venn diagram of the job's requirements: ${counts("proven")} proven on the resume and in code, ${counts("hidden")} in code but not on the resume, ${counts("unbacked")} on the resume but not in code, ${counts("gap")} in neither.`;

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${VENN.width} ${VENN.height}`} className="h-auto w-full" role="group" aria-label={summary} data-testid="three-way-venn">
        <defs>
          <filter id="tw-glow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="3" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        {circle(job, CIRCLE_COLORS.job, 0)}
        {circle(resume, CIRCLE_COLORS.resume, 0.08)}
        {circle(github, CIRCLE_COLORS.github, 0.16)}

        <g fontFamily="var(--font-mono), monospace" fontSize="12" letterSpacing="2" style={{ opacity: easeOut(span(progress, 0.2, 0.45)) }} aria-hidden="true">
          <text x={job.x} y={job.y - r - 12} textAnchor="middle" fill={CIRCLE_COLORS.job}>
            JOB
          </text>
          <text x={resume.x - 40} y={resume.y + r + 24} textAnchor="middle" fill={CIRCLE_COLORS.resume}>
            RESUME
          </text>
          <text x={github.x + 40} y={github.y + r + 24} textAnchor="middle" fill={CIRCLE_COLORS.github}>
            GITHUB
          </text>
        </g>

        {dots.map((dot, index) => {
          const start = 0.32 + (index / Math.max(1, dots.length)) * 0.45;
          const t = clamp01(span(progress, start, start + 0.22));
          const move = easeBack(t);
          const x = job.x + (dot.x - job.x) * move;
          const y = job.y - r * 0.55 + (dot.y - (job.y - r * 0.55)) * move;
          const color = REGION_COLORS[dot.region];
          const hollow = dot.region === "gap";
          const label = `${dot.name}: ${REGION_LABELS[dot.region]}`;
          return (
            <g
              key={dot.key}
              role="button"
              tabIndex={0}
              aria-label={label}
              data-testid="venn-dot"
              data-region={dot.region}
              style={{ opacity: easeOut(t), cursor: "pointer", outline: "none" }}
              onMouseEnter={() => setActive(dot)}
              onMouseLeave={() => setActive((current) => (current?.key === dot.key ? null : current))}
              onFocus={() => setActive(dot)}
              onBlur={() => setActive((current) => (current?.key === dot.key ? null : current))}
              onClick={() => focusRow(dot.key)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  focusRow(dot.key);
                }
              }}
            >
              <circle cx={x} cy={y} r={dot.r + 7} fill="transparent" />
              <circle
                cx={x}
                cy={y}
                r={dot.r}
                fill={hollow ? "var(--night)" : color}
                stroke={color}
                strokeWidth={hollow ? 1.6 : 0}
                filter={active?.key === dot.key || !hollow ? "url(#tw-glow)" : undefined}
              />
              {active?.key === dot.key && <circle cx={x} cy={y} r={dot.r + 4} fill="none" stroke={color} strokeWidth={1.4} />}
            </g>
          );
        })}

        {active && <Tooltip dot={active} />}
      </svg>
    </div>
  );
}

function Tooltip({ dot }: { dot: Dot }) {
  const width = Math.max(64, dot.name.length * 7.2 + 20);
  const x = Math.min(VENN.width - width - 4, Math.max(4, dot.x - width / 2));
  const above = dot.y > 60;
  const y = above ? dot.y - dot.r - 34 : dot.y + dot.r + 8;
  return (
    <g pointerEvents="none" aria-hidden="true">
      <rect x={x} y={y} width={width} height={26} rx={13} fill="var(--night)" stroke={REGION_COLORS[dot.region]} strokeOpacity={0.8} />
      <text x={x + width / 2} y={y + 17} textAnchor="middle" fontSize="12" fill="var(--night-foreground)" fontFamily="var(--font-sans), sans-serif">
        {dot.name}
      </text>
    </g>
  );
}
