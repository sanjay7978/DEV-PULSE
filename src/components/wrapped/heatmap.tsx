import { weekdayIndex } from "@/lib/wrapped";

const CELL = 10;
const GAP = 2.5;
const OPACITY = [0.32, 0.55, 0.8, 1];

/** The hero's calendar on Year in code, where the timeline's squares come from. */
export const HEATMAP_ID = "year-heatmap";

/** The drawing's size in its own units. */
export function heatmapSize(length: number, from: string): { width: number; height: number; cell: number } {
  return { width: Math.ceil((length + weekdayIndex(from)) / 7) * (CELL + GAP) - GAP, height: 7 * (CELL + GAP) - GAP, cell: CELL };
}

/** Where a day's square is. */
export function heatmapCell(index: number, from: string): { x: number; y: number } {
  const slot = index + weekdayIndex(from);
  return { x: Math.floor(slot / 7) * (CELL + GAP), y: (slot % 7) * (CELL + GAP) };
}

export const heatmapOpacity = (count: number, max: number): number => OPACITY[Math.min(3, Math.floor(Math.sqrt(count / max) * 4 - 0.0001))];

/**
 * The year as a contribution grid (weeks across, Monday on top). `reveal`
 * (0 → 1) fills it in day by day; `highlight` makes a run of days glow.
 */
export function Heatmap({
  days,
  from,
  reveal = 1,
  highlight,
  color = "var(--star-1)",
  highlightColor = "var(--star-3)",
  className,
}: {
  days: number[];
  from: string;
  reveal?: number;
  highlight?: { start: number; end: number; amount: number };
  color?: string;
  highlightColor?: string;
  className?: string;
}) {
  const max = Math.max(1, ...days);
  const shown = Math.round(reveal * days.length);
  const { width, height } = heatmapSize(days.length, from);

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className={className} aria-hidden="true" preserveAspectRatio="xMidYMid meet">
      {days.map((count, index) => {
        const { x, y } = heatmapCell(index, from);
        const lit = index < shown && count > 0;
        const inHighlight = highlight && index >= highlight.start && index <= highlight.end;
        const glowing = inHighlight && index - highlight.start < highlight.amount * (highlight.end - highlight.start + 1);
        const head = index === shown - 1 && reveal < 1;
        return (
          <rect
            key={index}
            x={x}
            y={y}
            width={CELL}
            height={CELL}
            rx={2.5}
            fill={glowing ? highlightColor : lit ? color : "var(--night-border)"}
            fillOpacity={glowing ? 1 : lit ? heatmapOpacity(count, max) * (highlight ? 0.45 : 1) : head ? 0.9 : 0.55}
            style={glowing ? { filter: `drop-shadow(0 0 4px ${highlightColor})` } : head ? { filter: `drop-shadow(0 0 6px ${color})` } : undefined}
          />
        );
      })}
    </svg>
  );
}
