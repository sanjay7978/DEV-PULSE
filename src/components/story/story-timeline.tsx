import { Reveal } from "@/components/ui/reveal";
import { chapterSize, type OriginStory, timeline } from "@/lib/origin-story";
import { pluralize } from "@/lib/wrapped";
import { BuildScene } from "./build-scene";
import { ChapterCard } from "./chapter-card";
import { LineEntry } from "./line-entry";
import { ProjectLines } from "./project-lines";
import { StoryProgress } from "./story-progress";

/**
 * The story as a vertical commit line with chapters on either side, grouped
 * by year. The sticky year marker is only as wide as the gap the line runs in
 * (48px on phones, 96px between the two columns), so it never covers text. Server-rendered; the line draws with a
 * CSS scroll timeline where supported (`.story-line` in globals.css).
 */
export function StoryTimeline({ story, reportPath, repoUrl }: { story: OriginStory; reportPath: string | null; repoUrl: (repo: string) => string | null }) {
  const years = timeline(story);
  let index = 0;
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
                        <BuildScene chapter={item.chapter} repoUrl={repoUrl} />
                      </Reveal>
                    );
                  }
                  const side = index++ % 2 === 0 ? "left" : "right";
                  return (
                    <Reveal key={item.type === "chapter" ? item.chapter.id : `projects-${item.projects[0].name}`} as="li">
                      {item.type === "projects" ? (
                        <ProjectLines projects={item.projects} side={side} repoUrl={repoUrl} />
                      ) : chapterSize(item.chapter.kind) === "line" ? (
                        <LineEntry chapter={item.chapter} side={side} />
                      ) : (
                        <ChapterCard chapter={item.chapter} side={side} reportPath={reportPath} repoUrl={repoUrl} />
                      )}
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
