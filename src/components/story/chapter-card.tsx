import { Boxes, CalendarDays, FileCode2, Flag, Flame, FlaskConical, Hammer, Moon, Sprout, Sunrise, Workflow } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { type Chapter, chapterDate, type ChapterKind } from "@/lib/origin-story";
import { cn } from "@/lib/utils";
import { STORY_LINK } from "./story-link";
import { CommitMomentView } from "./commit-moment";

export const KIND_STYLE: Record<ChapterKind, { icon: typeof Sprout; color: string; label: string }> = {
  origin: { icon: Sprout, color: "var(--contrib-4)", label: "Origin" },
  "first-tech": { icon: Boxes, color: "var(--star-2)", label: "New skill" },
  "first-tests": { icon: FlaskConical, color: "var(--star-5)", label: "Testing" },
  "first-ci": { icon: Workflow, color: "var(--star-4)", label: "Automation" },
  biggest: { icon: Hammer, color: "var(--star-3)", label: "Biggest build" },
  quiet: { icon: Moon, color: "var(--star-other)", label: "Quiet" },
  comeback: { icon: Sunrise, color: "var(--star-3)", label: "Comeback" },
  streak: { icon: Flame, color: "var(--star-4)", label: "Streak" },
  "peak-month": { icon: CalendarDays, color: "var(--star-1)", label: "Peak" },
  today: { icon: Flag, color: "var(--accent)", label: "Today" },
  empty: { icon: Sprout, color: "var(--star-other)", label: "Prologue" },
};

/**
 * One chapter: a node on the commit line and a card beside it. Hook-free, so
 * the whole story renders on the server and reads without JavaScript.
 * `reportPath` turns proofs into "show me the code" links (null on the sample).
 */
export function ChapterCard({ chapter, side, reportPath, repoUrl }: { chapter: Chapter; side: "left" | "right"; reportPath: string | null; repoUrl: (repo: string) => string | null }) {
  const style = KIND_STYLE[chapter.kind];
  const Icon = style.icon;
  const when = chapterDate(chapter);
  const added = chapter.commit?.keys.flatMap((key) => (key.startsWith("tech:") ? [key.slice(5)] : [])) ?? [];
  return (
    <div className={cn("relative pl-12 md:w-1/2 md:pl-0", side === "left" ? "md:pr-12" : "md:ml-auto md:pl-12")} data-testid="story-chapter" data-kind={chapter.kind} data-size="card" data-date-kind={chapter.dateKind}>
      <span
        aria-hidden="true"
        className={cn("story-node absolute top-5 grid size-8 place-items-center rounded-full border-2 bg-background", "left-0 md:left-auto", side === "left" ? "md:-right-4" : "md:-left-4")}
        style={{ borderColor: style.color, color: style.color, boxShadow: `0 0 18px -2px ${style.color}` }}
      >
        <Icon className="size-4" />
      </span>
      <article className="gh-box relative overflow-hidden p-4 sm:p-5">
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-0.5" style={{ background: `linear-gradient(90deg, transparent, ${style.color}, transparent)` }} />
        <p className="flex flex-wrap items-center gap-x-2 text-sm font-semibold">
          <span>
            {when.prefix}
            <time dateTime={when.dateTime}>{when.label}</time>
          </span>
          <span aria-hidden="true">·</span>
          {/* The star colour alone is too light to read on white, so it is mixed with the text colour. */}
          <span style={{ color: `color-mix(in oklab, ${style.color} 45%, var(--foreground))` }}>{style.label}</span>
        </p>
        <h3 className="mt-1.5 text-lg font-semibold tracking-tight [overflow-wrap:anywhere]">{chapter.title}</h3>
        <p className="mt-1 text-sm text-muted-foreground">{chapter.body}</p>
        {(chapter.technologies.length > 0 || chapter.repos.length > 0 || chapter.proof) && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            {chapter.technologies.map((technology) => (
              <Badge key={technology} variant="accent">
                {technology}
              </Badge>
            ))}
            {chapter.repos.map((repo) => {
              const url = repoUrl(repo);
              return url ? (
                <a key={repo} href={url} target="_blank" rel="noreferrer" className={cn(STORY_LINK, "font-mono text-xs text-muted-foreground underline-offset-4 hover:text-primary hover:underline")}>
                  <span className="[overflow-wrap:anywhere]">{repo}</span>
                </a>
              ) : (
                <span key={repo} className="font-mono text-xs text-muted-foreground [overflow-wrap:anywhere]">
                  {repo}
                </span>
              );
            })}
            {chapter.proof && reportPath && (
              <a
                href={`${reportPath}#proof=${encodeURIComponent(chapter.proof.repo)}:${encodeURIComponent(chapter.proof.claim)}`}
                className={cn(STORY_LINK, "ml-auto gap-1 text-xs font-medium text-accent hover:underline")}
                data-testid="story-proof"
              >
                <FileCode2 aria-hidden="true" className="size-3.5" />
                Show me the code
              </a>
            )}
          </div>
        )}
        {chapter.commit && <CommitMomentView commit={chapter.commit} date={chapter.date} added={added.length < chapter.technologies.length ? added : []} repoUrl={repoUrl(chapter.repos[0])} />}
      </article>
    </div>
  );
}
