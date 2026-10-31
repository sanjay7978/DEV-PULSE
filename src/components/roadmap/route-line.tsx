"use client";

import { useProgress } from "@/components/ui/use-progress";
import { easeOut, span } from "@/components/wrapped/motion";
import type { Milestone, Roadmap } from "@/lib/skill-roadmap";

const WIDTH = 1000;
const HEIGHT = 230;
const LEFT = 70;
const RIGHT = 930;
const DURATION_MS = 2_200;

export const STATUS_COLORS: Record<Milestone["status"], string> = { done: "var(--star-1)", "in-progress": "var(--star-3)", todo: "var(--night-muted)" };
export const STATUS_LABELS: Record<Milestone["status"], string> = { done: "Done", "in-progress": "In progress", todo: "To do" };

const TOP = 62;
const BOTTOM = 172;

/** The fit range to draw: from a round number below "now" up to 100%. */
function fitScale(now: number | null): { low: number; y: (fit: number | null) => number } {
  const low = now === null ? 0 : Math.max(0, Math.min(80, Math.floor((now - 10) / 10) * 10));
  // Higher job fit sits higher on the line.
  return { low, y: (fit) => (fit === null ? (TOP + BOTTOM) / 2 : BOTTOM - ((Math.max(low, fit) - low) / (100 - low)) * (BOTTOM - TOP)) };
}

export const milestoneAnchor = (index: number) => `milestone-${index + 1}`;

/**
 * The roadmap as a metro line that climbs with the projected job fit: "now"
 * on the left, one station per milestone. Done stretches are lit; the next
 * station pulses. A pure function of progress.
 */
export function RouteLine({ roadmap }: { roadmap: Roadmap }) {
  const progress = useProgress(DURATION_MS);
  const { milestones } = roadmap;
  const { low, y: yFor } = fitScale(roadmap.now.fit);
  const gridlines = [low, Math.round((low + 100) / 2), 100];
  const step = milestones.length > 0 ? (RIGHT - LEFT) / milestones.length : 0;
  const points = [{ x: LEFT, y: yFor(roadmap.now.fit) }, ...milestones.map((milestone, index) => ({ x: LEFT + step * (index + 1), y: yFor(milestone.fitAfter) }))];
  const next = milestones.findIndex((milestone) => milestone.status !== "done");
  const label = `Route from GitHub fit ${roadmap.now.fit ?? "n/a"}% now to ${roadmap.done.fit ?? "n/a"}% after ${milestones.length} milestones; ${roadmap.completed} done.`;

  return (
    <div className="overflow-x-auto rounded-2xl border border-night-border bg-night">
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="h-auto w-full min-w-[640px]" role="group" aria-label={label} data-testid="route-line">
        <defs>
          <filter id="route-glow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Fit gridlines. */}
        {gridlines.map((fit) => (
          <g key={fit} aria-hidden="true">
            <line x1={LEFT - 30} x2={RIGHT + 30} y1={yFor(fit)} y2={yFor(fit)} stroke="var(--night-border)" strokeDasharray="3 6" />
            <text x={RIGHT + 40} y={yFor(fit) + 4} fontSize="11" fill="var(--night-muted)" fontFamily="var(--font-mono), monospace">
              {fit}%
            </text>
          </g>
        ))}

        {/* The line, drawn segment by segment. */}
        {milestones.map((milestone, index) => {
          const a = points[index];
          const b = points[index + 1];
          const t = easeOut(span(progress, (index / milestones.length) * 0.6, ((index + 1) / milestones.length) * 0.6 + 0.05));
          const done = milestone.status === "done";
          return (
            <path
              key={milestone.id}
              d={`M ${a.x} ${a.y} C ${a.x + step / 2} ${a.y}, ${b.x - step / 2} ${b.y}, ${b.x} ${b.y}`}
              fill="none"
              stroke={done ? STATUS_COLORS.done : "var(--night-muted)"}
              strokeOpacity={done ? 1 : 0.55}
              strokeWidth={done ? 4 : 2.5}
              strokeLinecap="round"
              pathLength={1}
              strokeDasharray="1"
              strokeDashoffset={1 - t}
              filter={done ? "url(#route-glow)" : undefined}
              aria-hidden="true"
            />
          );
        })}

        {/* Now. */}
        <g aria-hidden="true">
          <circle cx={points[0].x} cy={points[0].y} r={7} fill="var(--night-foreground)" />
          <text x={points[0].x} y={points[0].y - 18} textAnchor="middle" fontSize="12" fill="var(--night-muted)" fontFamily="var(--font-mono), monospace">
            NOW
          </text>
          <text x={points[0].x} y={points[0].y + 30} textAnchor="middle" fontSize="16" fontWeight="600" fill="var(--night-foreground)">
            {roadmap.now.fit === null ? "–" : `${roadmap.now.fit}%`}
          </text>
        </g>

        {/* Stations. */}
        {milestones.map((milestone, index) => {
          const point = points[index + 1];
          const t = easeOut(span(progress, ((index + 1) / milestones.length) * 0.6, ((index + 1) / milestones.length) * 0.6 + 0.2));
          const color = STATUS_COLORS[milestone.status];
          const done = milestone.status === "done";
          return (
            <a
              key={milestone.id}
              href={`#${milestoneAnchor(index)}`}
              aria-label={`Milestone ${index + 1}: ${milestone.title}. ${STATUS_LABELS[milestone.status]}. GitHub fit after it: ${milestone.fitAfter ?? "n/a"}%.`}
              data-testid="route-station"
              data-status={milestone.status}
              style={{ opacity: t }}
              className="outline-none [&:focus-visible_circle.ring]:stroke-[3]"
            >
              {index === next && <circle className="route-pulse" cx={point.x} cy={point.y} r={20} fill="none" stroke={color} strokeWidth={2} />}
              <circle className="ring" cx={point.x} cy={point.y} r={16} fill={done ? color : "var(--night)"} stroke={color} strokeWidth={2} filter={done ? "url(#route-glow)" : undefined} />
              <text x={point.x} y={point.y + 5} textAnchor="middle" fontSize="14" fontWeight="700" fill={done ? "var(--night)" : "var(--night-foreground)"}>
                {done ? "✓" : index + 1}
              </text>
              <text x={point.x} y={point.y + 42} textAnchor="middle" fontSize="16" fontWeight="600" fill="var(--night-foreground)">
                {milestone.fitAfter === null ? "–" : `${milestone.fitAfter}%`}
              </text>
              <text x={point.x} y={point.y - 26} textAnchor="middle" fontSize="11" fill="var(--night-muted)" fontFamily="var(--font-mono), monospace">
                {milestone.effort}
              </text>
            </a>
          );
        })}
      </svg>
    </div>
  );
}
