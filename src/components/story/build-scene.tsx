import { Badge } from "@/components/ui/badge";
import { type Chapter, chapterDate } from "@/lib/origin-story";
import { BuildPicture } from "./build-picture";
import { KIND_STYLE } from "./chapter-card";
import { CommitCount } from "./commit-count";
import { STORY_LINK } from "./story-link";

/**
 * The biggest build, full width: the one large scene on the timeline. Dark in
 * both themes like the hero. It sits above the year marker (z-20), which
 * passes behind it.
 */
export function BuildScene({ chapter, days, repoUrl }: { chapter: Chapter; days?: React.ReactNode; repoUrl: (repo: string) => string | null }) {
  const style = KIND_STYLE[chapter.kind];
  const Icon = style.icon;
  const when = chapterDate(chapter);
  const [repo] = chapter.repos;
  const url = repoUrl(repo);
  const build = chapter.build!;
  return (
    <article
      className="dark relative z-20 grid items-center gap-8 overflow-hidden rounded-xl border border-night-border bg-night p-6 text-night-foreground shadow-card sm:p-10 md:grid-cols-2 md:gap-14"
      data-testid="story-chapter"
      data-kind={chapter.kind}
      data-size="scene"
      data-date-kind={chapter.dateKind}
    >
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-x-2 text-sm font-semibold">
          <Icon aria-hidden="true" className="size-4" style={{ color: style.color }} />
          <span>
            {when.prefix}
            <time dateTime={when.dateTime}>{when.label}</time>
          </span>
          <span aria-hidden="true">·</span>
          <span style={{ color: style.color }}>{style.label}</span>
        </p>
        <h3 className="mt-3 text-2xl text-balance font-semibold tracking-tight [overflow-wrap:anywhere] sm:text-3xl">{chapter.title}</h3>
        <p className="mt-6">
          <CommitCount value={build.commits} className="block font-display text-6xl font-semibold leading-none tracking-tight sm:text-7xl" />
          <span className="mt-2 block text-sm text-night-muted">{chapter.body.replace(/^[\d,]+ /, "")}</span>
        </p>
        {chapter.technologies.length > 0 && (
          <div className="mt-6 flex flex-wrap gap-1.5">
            {chapter.technologies.map((technology) => (
              <Badge key={technology} variant="accent">
                {technology}
              </Badge>
            ))}
          </div>
        )}
        {days}
        {url && (
          <a href={url} target="_blank" rel="noreferrer" className={`${STORY_LINK} mt-4 font-mono text-sm text-accent hover:underline`}>
            <span className="[overflow-wrap:anywhere]">{repo}</span>
          </a>
        )}
      </div>
      <BuildPicture repo={repo} commits={build.commits} image={build.image} />
    </article>
  );
}
