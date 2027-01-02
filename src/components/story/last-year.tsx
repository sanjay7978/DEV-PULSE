import { Download } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { CardSummary } from "@/components/wrapped/slides";
import { WrappedButton } from "@/components/wrapped/wrapped-button";
import { WrappedPlayer } from "@/components/wrapped/wrapped-player";
import { LiftingHeatmap } from "./lifting-heatmap";
import { formatRange, type WrappedReport, wrappedStats } from "@/lib/wrapped";

export interface YearInCode {
  report: WrappedReport;
  /** The PNG behind "Download image". */
  cardUrl: string;
  /** The link "Share" sends; relative to this site. */
  shareUrl: string;
}

/** The last 12 months at the top of Year in code: the calendar and its numbers, with the slides one click away. */
export function LastYear({ year, timeline }: { year: YearInCode; timeline: string }) {
  const stats = wrappedStats(year.report);
  // The hero is dark in both themes, so this panel keeps the dark borders and buttons too.
  return (
    <section aria-labelledby="last-year-heading" className="dark mt-10 rounded-xl border border-night-border bg-night/60 p-5 sm:p-7" data-testid="last-year">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 id="last-year-heading" className="text-sm text-night-muted">
            The last 12 months{stats.from && stats.to ? `, ${formatRange(stats.from, stats.to)}` : ""}
          </h2>
          <p className="mt-1 text-2xl font-semibold tracking-tight text-[color:var(--star-3)]">{stats.archetype.title}</p>
          <p className="mt-1 text-sm text-night-muted">{stats.archetype.evidence}</p>
        </div>
        <div className="flex flex-wrap gap-2" data-print-hide>
          <WrappedButton label="Play the year" />
          <a href={year.cardUrl} download={`devpulse-year-${stats.username}.png`} className={buttonVariants({ variant: "ghost", size: "sm" })}>
            <Download aria-hidden="true" className="size-3.5" />
            Download image
          </a>
        </div>
      </div>
      {stats.from && <LiftingHeatmap days={stats.days} from={stats.from} className="mt-6" />}
      {/* In front of the squares that fall past it. */}
      <div className="relative mt-6">
        <CardSummary stats={stats} className="sm:grid-cols-4" />
      </div>
      <WrappedPlayer report={year.report} cardUrl={year.cardUrl} shareUrl={year.shareUrl} timeline={timeline} />
    </section>
  );
}
