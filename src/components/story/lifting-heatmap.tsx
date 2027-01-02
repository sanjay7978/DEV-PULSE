import { HEATMAP_ID, heatmapCell, heatmapSize, heatmapOpacity } from "@/components/wrapped/heatmap";

/** Interleaved groups the squares move in: each is one layer, however many days it holds. */
const FLOCKS = 12;

/**
 * The hero's calendar. Its squares lift off and fall towards the timeline as
 * it scrolls away (`.day-flock` in globals.css), leaving the empty grid. The
 * scroll position drives it, so at the top of the page, without support for
 * scroll timelines and under reduced motion it is simply the whole calendar.
 */
export function LiftingHeatmap({ days, from, className }: { days: number[]; from: string; className?: string }) {
  const { width, height, cell } = heatmapSize(days.length, from);
  const max = Math.max(1, ...days);
  const square = (index: number) => {
    const { x, y } = heatmapCell(index, from);
    return `M${x + 2.5} ${y}h${cell - 5}a2.5 2.5 0 0 1 2.5 2.5v${cell - 5}a2.5 2.5 0 0 1-2.5 2.5h-${cell - 5}a2.5 2.5 0 0 1-2.5-2.5v-${cell - 5}a2.5 2.5 0 0 1 2.5-2.5z`;
  };
  const flocks = Array.from({ length: FLOCKS }, (_, flock) => days.flatMap((count, index) => (count > 0 && (index * 5) % FLOCKS === flock ? [{ index, opacity: heatmapOpacity(count, max) }] : [])));
  return (
    <div id={HEATMAP_ID} className={className} aria-hidden="true" data-testid="year-heatmap">
      <div className="day-field relative">
        <svg viewBox={`0 0 ${width} ${height}`} className="block h-auto w-full">
          <path d={days.map((_, index) => square(index)).join("")} fill="var(--night-border)" fillOpacity={0.55} />
        </svg>
        {flocks.map((squares, flock) => squares.length > 0 && (
          <svg key={flock} viewBox={`0 0 ${width} ${height}`} className="day-flock absolute inset-0 size-full overflow-visible" style={{ "--flock": flock, "--drift": ((flock * 7) % FLOCKS) - FLOCKS / 2 } as React.CSSProperties}>
            {squares.map(({ index, opacity }) => (
              <path key={index} d={square(index)} fill="var(--star-1)" fillOpacity={opacity} />
            ))}
          </svg>
        ))}
      </div>
    </div>
  );
}
