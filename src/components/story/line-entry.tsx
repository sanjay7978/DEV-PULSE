import { type Chapter, chapterDate } from "@/lib/origin-story";
import { cn } from "@/lib/utils";
import { KIND_STYLE } from "./chapter-card";

/** A small event: a title and a sentence on the line, without a card. */
export function LineEntry({ chapter, side }: { chapter: Chapter; side: "left" | "right" }) {
  const style = KIND_STYLE[chapter.kind];
  const Icon = style.icon;
  const when = chapterDate(chapter);
  return (
    <div className={cn("relative pl-12 md:w-1/2 md:pl-0", side === "left" ? "md:pr-12" : "md:ml-auto md:pl-12")} data-testid="story-chapter" data-kind={chapter.kind} data-size="line" data-date-kind={chapter.dateKind}>
      <span
        aria-hidden="true"
        className={cn("absolute top-0 grid size-6 place-items-center rounded-full border bg-background", "left-1 md:left-auto", side === "left" ? "md:-right-3" : "md:-left-3")}
        style={{ borderColor: style.color, color: style.color }}
      >
        <Icon className="size-3" />
      </span>
      <div className="flex flex-wrap items-baseline gap-x-2">
        <h3 className="font-semibold tracking-tight">{chapter.title}</h3>
        <time dateTime={when.dateTime} className="text-xs text-muted-foreground">
          {when.label}
        </time>
      </div>
      <p className="mt-0.5 text-sm text-muted-foreground">{chapter.body}</p>
    </div>
  );
}
