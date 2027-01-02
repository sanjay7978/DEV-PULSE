import { Reveal } from "@/components/ui/reveal";
import { chapterStrip, STRIP_COLUMNS } from "@/lib/chapter-days";
import { type Chapter, chapterSize, type OriginStory, timeline } from "@/lib/origin-story";
import { cn } from "@/lib/utils";
import { pluralize } from "@/lib/wrapped";
import { BuildScene } from "./build-scene";
import { ChapterCard, KIND_STYLE } from "./chapter-card";
import { DayStrip } from "./day-strip";
import { LineEntry } from "./line-entry";
import { ProjectLines } from "./project-lines";
import { StoryProgress } from "./story-progress";

/**
 * The story as a vertical commit line with chapters on either side, grouped
 * by year. The sticky year marker is only as wide as the gap the line runs in
 * (48px on phones, 96px between the two columns), so it never covers text. Server-rendered; the line draws with a
 * CSS scroll timeline where supported (`.story-line` in globals.css).
 */
export function StoryTimeline({ story, calendar, reportPath, repoUrl }: { story: OriginStory; /** The hero's calendar; null when there is none. */ calendar: { days: number[]; from: string } | null; reportPath: string | null; repoUrl: (repo: string) => string | null }) {
  const years = timeline(story);
  let index = 0;
  /** Room for the strip beside a chapter, so a long stretch never reaches the next one: 9px a row, its offset and its dates. */
  const roomFor = (chapter: Chapter) => {
    const strip = calendar && chapterStrip(chapter.covers, calendar);
    return strip ? ({ "--strip-room": `${Math.ceil(strip.days.length / STRIP_COLUMNS) * 9 + 56}px` } as React.CSSProperties) : undefined;
  };
  /** The weeks around a chapter, in the empty half beside it on a wide screen and under it on a phone. */
  const daysOf = (chapter: Chapter, className: string) => {
    const strip = calendar && chapterStrip(chapter.covers, calendar);
    return strip && calendar && <DayStrip strip={strip} calendar={{ from: calendar.from, length: calendar.days.length }} color={KIND_STYLE[chapter.kind].color} className={className} />;
  };
  return (
    <div className="relative" data-testid="story-timeline">
      <StoryProgress years={years.map(({ year }) => year)} />
      <div aria-hidden="true" className="story-track absolute bottom-0 left-4 top-0 w-0.5 overflow-hidden rounded-full bg-border md:left-1/2 md:-translate-x-1/2">
        <div className="story-line absolute inset-0 rounded-full" />
      </div>
      <ol className="relative space-y-10">
        {years.map(({ year, items }) => {
          const era = story.eras.find((item) => item.year === year);
          return (
            <li key={year} id={`year-${year}`} data-story-year={year} className="scroll-mt-24">
              <div className="pointer-events-none sticky top-20 z-10 flex h-8 items-center md:justify-center">
                <span className="rounded-full border border-border bg-card px-1.5 py-1 font-display text-xs font-semibold tabular-nums shadow-card md:px-3 md:text-base md:leading-6" data-testid="story-year">
                  {year}
                </span>
              </div>
              {era && (
                <p className="-mt-8 flex h-8 items-center pl-12 text-sm text-muted-foreground md:pl-[calc(50%+3rem)]">
                  {[era.projects > 0 ? pluralize(era.projects, "project") : null, era.newTechnologies.length > 0 ? pluralize(era.newTechnologies.length, "new skill") : null].filter(Boolean).join(" · ")}
                </p>
              )}
              <ol className="mt-6 space-y-6">
                {items.map((item) => {
                  if (item.type === "chapter" && chapterSize(item.chapter.kind) === "scene") {
                    return (
                      <Reveal key={item.chapter.id} as="li" className="relative z-20 md:py-6">
                        <BuildScene chapter={item.chapter} days={daysOf(item.chapter, "mt-6 max-w-sm")} repoUrl={repoUrl} />
                      </Reveal>
                    );
                  }
                  const side = index++ % 2 === 0 ? "left" : "right";
                  return (
                    <Reveal key={item.type === "chapter" ? item.chapter.id : `projects-${item.projects[0].name}`} as="li" className="relative">
                      <div className="md:min-h-[var(--strip-room)]" style={item.type === "chapter" ? roomFor(item.chapter) : undefined}>
                        {item.type === "projects" ? (
                          <ProjectLines projects={item.projects} side={side} repoUrl={repoUrl} />
                        ) : chapterSize(item.chapter.kind) === "line" ? (
                          <LineEntry chapter={item.chapter} side={side} />
                        ) : (
                          <ChapterCard chapter={item.chapter} side={side} reportPath={reportPath} repoUrl={repoUrl} />
                        )}
                      </div>
                      {item.type === "chapter" && daysOf(item.chapter, cn("ml-12 mt-3 max-w-xs md:absolute md:m-0 md:w-72", chapterSize(item.chapter.kind) === "line" ? "md:top-1.5" : "md:top-7", side === "left" ? "md:left-[calc(50%+3rem)]" : "md:right-[calc(50%+3rem)]"))}
                    </Reveal>
                  );
                })}
              </ol>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
