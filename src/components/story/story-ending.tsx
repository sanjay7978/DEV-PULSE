import Link from "next/link";
import { HoloCard } from "@/components/card/holo-card";
import { ScoreGauge } from "@/components/report/score-gauge";
import { buttonVariants } from "@/components/ui/button";
import type { DevCard } from "@/lib/dev-card";
import type { OriginStory } from "@/lib/origin-story";
import { cn } from "@/lib/utils";
import { pluralize, wrappedStats } from "@/lib/wrapped";
import { ArchetypeFace } from "./archetype-card";
import type { YearInCode } from "./last-year";
import { StoryActions } from "./story-actions";
import { STORY_LINK } from "./story-link";

/** The end of the story: the year's archetype as a card to keep. Without a calendar there is no honest archetype, so the score stands alone. */
export function StoryEnding({ story, year, card, reportUrl }: { story: OriginStory; year?: YearInCode; card: DevCard; reportUrl: string }) {
  const stats = year ? wrappedStats(year.report) : null;
  return (
    <section className={cn("gh-box flex flex-col items-center gap-8 p-6 text-center sm:p-10", year ? "md:flex-row md:gap-14 md:text-left" : "sm:flex-row sm:text-left")} data-testid="story-ending">
      {stats ? (
        <div className="w-full max-w-[19rem] shrink-0">
          <HoloCard card={card} front={<ArchetypeFace stats={stats} card={card} />} id="archetype" flippable label={`${stats.name}'s archetype card: ${stats.archetype.title}. Press to flip it over.`} />
        </div>
      ) : (
        <ScoreGauge score={story.today.score} size={128} />
      )}
      <div className="min-w-0 flex-1">
        <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">To be continued</h2>
        <p className="mt-2 text-muted-foreground">
          {pluralize(story.today.projects, "original project")} and {pluralize(story.today.technologies, "technology", "technologies")} proven in code so far, for a score of <span className="whitespace-nowrap">{story.today.score} / 100</span>. The next chapter is the next commit.
        </p>
        <div className="mt-6">
          {stats && year ? (
            <StoryActions name={stats.name} archetype={stats.archetype.title} username={stats.username} cardUrl={year.cardUrl} shareUrl={year.shareUrl} />
          ) : (
            <Link href="/#try-username" className={cn(buttonVariants({ variant: "outline" }), "max-md:h-11")}>
              Make yours
            </Link>
          )}
        </div>
        <p className="mt-4 text-sm">
          <Link href={reportUrl} className={`${STORY_LINK} font-medium text-accent hover:underline`}>
            Full report
          </Link>
        </p>
      </div>
    </section>
  );
}
