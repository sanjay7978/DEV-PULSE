import { contributionWeeks } from "@/lib/contribution-levels";

const WEEKS = 53;

/**
 * The profile's own contribution graph as the hero's cover: the last year,
 * GitHub-shaded, rising in column by column (CSS only, so it shows without JS).
 */
export function ActivityBanner({ days }: { days: number[] | null }) {
  const weeks = contributionWeeks(days ?? [], WEEKS);
  return (
    <div aria-hidden="true" className="relative h-28 overflow-hidden border-b border-border bg-[var(--night)] sm:h-32">
      <div className="absolute inset-0 flex items-center justify-end gap-[3px] px-4 opacity-90 sm:gap-1 sm:px-6">
        {weeks.map((week, column) => (
          <div key={column} className="flex flex-col gap-[3px] sm:gap-1" style={{ animationDelay: `${column * 14}ms` }}>
            {week.map((level, row) => (
              <span
                key={row}
                className="cell-pop block size-[9px] rounded-[2px] sm:size-[11px]"
                style={{
                  background: level === 0 ? "color-mix(in oklab, var(--night-border) 70%, transparent)" : `var(--contrib-${level})`,
                  animationDelay: `${column * 14 + row * 10}ms`,
                  boxShadow: level === 4 ? "0 0 8px color-mix(in oklab, var(--contrib-4) 60%, transparent)" : undefined,
                }}
              />
            ))}
          </div>
        ))}
      </div>
      {/* Fade the graph into the card on the left, under the avatar. */}
      <div className="absolute inset-0 bg-gradient-to-r from-[var(--night)] via-transparent to-transparent" />
      <div className="absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-[var(--night)]/70 to-transparent" />
    </div>
  );
}
