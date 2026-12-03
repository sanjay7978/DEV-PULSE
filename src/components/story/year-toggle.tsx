"use client";

import { Segmented } from "@/components/ui/segmented";
import { WrappedPlayer } from "@/components/wrapped/wrapped-player";
import { openWrapped, type WrappedReport } from "@/lib/wrapped";

export interface YearInCode {
  report: WrappedReport;
  cardUrl: string;
  shareUrl: string;
}

/** "This year" opens the Wrapped story over this page; "All years" is the timeline you're on. */
export function YearToggle({ year, storyUrl }: { year: YearInCode; storyUrl: string }) {
  return (
    <>
      <Segmented
        label="Year in code view"
        value="all"
        options={[
          ["year", "This year"],
          ["all", "All years"],
        ]}
        onChange={(next) => {
          if (next === "year") openWrapped();
        }}
        className="mt-6 w-fit [&>button]:px-4"
      />
      <WrappedPlayer report={year.report} cardUrl={year.cardUrl} shareUrl={year.shareUrl} storyUrl={storyUrl} />
    </>
  );
}
