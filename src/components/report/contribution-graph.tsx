import { contributionCalendar } from "@/lib/contribution-levels";
import { cn } from "@/lib/utils";

const CELL = 11;
const STEP = 14;
const LEFT = 30;
const TOP = 18;
const DAY_LABELS: Array<[number, string]> = [
  [1, "Mon"],
  [3, "Wed"],
  [5, "Fri"],
];

const fill = (level: number) => (level === 0 ? "var(--contrib-0)" : `var(--contrib-${level})`);

function describe(count: number, date: string): string {
  const day = new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  return `${count === 0 ? "No" : count} contribution${count === 1 ? "" : "s"} on ${day}`;
}

/**
 * The profile's real contribution calendar, drawn the way GitHub draws it:
 * weeks as columns, month and weekday labels, a legend, and a tooltip per day.
 * Server-safe SVG; the cells fade in once with CSS, so it shows without JS.
 */
export function ContributionGraph({
  activity,
  className,
  compact = false,
  fit = false,
}: {
  activity: { to: string; days: number[] } | null;
  className?: string;
  compact?: boolean;
  /** Scale to the container's width instead of scrolling. */
  fit?: boolean;
}) {
  if (!activity || activity.days.length === 0) {
    return (
      <p className={cn("text-sm text-muted-foreground", className)} data-testid="contribution-graph">
        GitHub didn&apos;t return a contribution calendar for this profile.
      </p>
    );
  }
  const calendar = contributionCalendar(activity);
  const width = LEFT + calendar.weeks.length * STEP;
  const height = TOP + 7 * STEP;

  return (
    <figure className={cn("min-w-0", className)} data-testid="contribution-graph">
      <figcaption className={cn("mb-2 text-sm", compact && "text-xs")}>
        <span className="font-semibold tabular-nums">{calendar.total.toLocaleString("en-US")}</span> contributions in the last year
      </figcaption>
      {/* Scales to fit; on narrow screens it scrolls, starting from the newest weeks (a reversed row starts scrolled to the end). */}
      <div className={cn(!fit && "thin-scroll flex flex-row-reverse overflow-x-auto")}>
        <svg
          viewBox={`0 0 ${width} ${height}`}
          width="100%"
          className={cn("block h-auto w-full shrink-0", !fit && "min-w-[600px]")}
          role="img"
          aria-label={`${calendar.total} contributions between ${calendar.from} and ${calendar.to}`}
        >
          <g fontSize="10" fill="var(--muted-foreground)" fontFamily="var(--font-sans), sans-serif">
            {calendar.months.map((month) => (
              <text key={`${month.label}-${month.column}`} x={LEFT + month.column * STEP} y={10}>
                {month.label}
              </text>
            ))}
            {DAY_LABELS.map(([row, label]) => (
              <text key={label} x={0} y={TOP + row * STEP + 9}>
                {label}
              </text>
            ))}
          </g>
          {calendar.weeks.map((week, column) => (
            <g key={column} className="cell-in" style={{ animationDelay: `${column * 12}ms` }}>
              {week.map((cell, row) =>
                cell ? (
                  <rect
                    key={row}
                    x={LEFT + column * STEP}
                    y={TOP + row * STEP}
                    width={CELL}
                    height={CELL}
                    rx={2}
                    fill={fill(cell.level)}
                    stroke="color-mix(in oklab, var(--foreground) 6%, transparent)"
                    data-date={cell.date}
                    data-count={cell.count}
                  >
                    <title>{describe(cell.count, cell.date)}</title>
                  </rect>
                ) : null,
              )}
            </g>
          ))}
        </svg>
      </div>
      <div className="mt-1.5 flex items-center justify-end gap-1 text-[11px] text-muted-foreground" aria-hidden="true">
        Less
        {[0, 1, 2, 3, 4].map((level) => (
          <span key={level} className="size-[10px] rounded-[2px]" style={{ background: fill(level), boxShadow: "inset 0 0 0 1px color-mix(in oklab, var(--foreground) 6%, transparent)" }} />
        ))}
        More
      </div>
    </figure>
  );
}
