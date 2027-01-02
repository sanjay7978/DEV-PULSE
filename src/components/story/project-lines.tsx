import type { ProjectLine } from "@/lib/origin-story";
import { cn } from "@/lib/utils";
import { formatDay, pluralize } from "@/lib/wrapped";

const MAX_TECHNOLOGIES = 3;

/** Projects no chapter is about, one line each, on the same commit line as the chapters. */
export function ProjectLines({ projects, side, repoUrl }: { projects: ProjectLine[]; side: "left" | "right"; repoUrl: (repo: string) => string | null }) {
  return (
    <div className={cn("relative pl-12 md:w-1/2 md:pl-0", side === "left" ? "md:pr-12" : "md:ml-auto md:pl-12")} data-testid="story-projects">
      <span aria-hidden="true" className={cn("absolute top-1.5 size-3 rounded-full border-2 border-border-strong bg-background", "left-2.5 md:left-auto", side === "left" ? "md:-right-1.5" : "md:-left-1.5")} />
      <p className="text-sm font-semibold">Also started</p>
      <ul className="mt-1 space-y-1">
        {projects.map((project) => {
          const url = repoUrl(project.name);
          const details = [project.commits ? pluralize(project.commits, "commit") : null, ...project.technologies.slice(0, MAX_TECHNOLOGIES)].filter(Boolean);
          return (
            <li key={project.name} className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
              <time dateTime={project.date} className="w-14 shrink-0 tabular-nums">
                {formatDay(project.date)}
              </time>
              {url ? (
                <a href={url} target="_blank" rel="noreferrer" className="inline-flex min-h-6 items-center font-medium max-md:min-h-9 text-foreground underline-offset-4 [overflow-wrap:anywhere] hover:text-primary hover:underline">
                  {project.name}
                </a>
              ) : (
                <span className="font-medium text-foreground [overflow-wrap:anywhere]">{project.name}</span>
              )}
              {details.length > 0 && <span className="text-xs">{details.join(" · ")}</span>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
