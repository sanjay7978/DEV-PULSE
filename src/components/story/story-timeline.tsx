import { Reveal } from "@/components/ui/reveal";
import { type OriginStory, timeline } from "@/lib/origin-story";
import { pluralize } from "@/lib/wrapped";
import { ChapterCard } from "./chapter-card";
import { ProjectLines } from "./project-lines";
import { StoryProgress } from "./story-progress";

/**
 * The story as a vertical commit line with chapters on either side, grouped
 * by year with a sticky year marker. Server-rendered; the line draws with a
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
            <li key={year} id={`year-${year}`} data-story-year={year} className="scroll-mt-24 space-y-6">
              <div className="sticky top-20 z-10 flex justify-start pl-12 md:justify-center md:pl-0">
                <div className="glass rounded-full border border-border px-4 py-1.5 text-center shadow-sm">
                  <span className="font-display text-lg font-semibold">{year}</span>
                  {era && (
                    <span className="ml-2 font-mono text-[11px] text-subtle-foreground">
                      {[era.projects > 0 ? pluralize(era.projects, "project") : null, era.newTechnologies.length > 0 ? pluralize(era.newTechnologies.length, "new skill") : null].filter(Boolean).join(" · ")}
                    </span>
                  )}
                </div>
              </div>
              <ol className="space-y-6">
                {items.map((item) => {
                  const side = index++ % 2 === 0 ? "left" : "right";
                  return (
                    <Reveal key={item.type === "chapter" ? item.chapter.id : `projects-${item.projects[0].name}`} as="li">
                      {item.type === "chapter" ? <ChapterCard chapter={item.chapter} side={side} reportPath={reportPath} repoUrl={repoUrl} /> : <ProjectLines projects={item.projects} side={side} repoUrl={repoUrl} />}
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
