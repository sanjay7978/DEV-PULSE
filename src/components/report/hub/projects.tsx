import { ArrowUpRight, GitFork, Star } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Reveal } from "@/components/ui/reveal";
import type { AnalysisResult } from "@/types";
import { CodeCity } from "@/components/city/code-city";
import { buildCity } from "@/lib/code-city";
import { ProjectsGrid } from "./projects-grid";
import { type HubSectionProps, SectionLabel } from "./shared";

const CLASSIFICATION_LABELS: Record<AnalysisResult["repositories"][number]["classification"], string | null> = {
  original: null,
  tutorial: "Tutorial / boilerplate",
  "low-authorship": "Mostly others' commits",
  fork: "Fork",
  empty: "Empty",
};

/** Projects tab: the top repositories by evidence, then every inspected repository as a card. */
export function ProjectsTab({ result, Section }: Omit<HubSectionProps, "Sub">) {
  const languagesByRepo: Record<string, string[]> = {};
  for (const technology of result.technologies) {
    if (technology.category !== "language" || technology.strength !== "strong") continue;
    for (const repo of technology.repos) (languagesByRepo[repo] ??= []).push(technology.name);
  }

  return (
    <>
      <CodeCity city={buildCity(result)} owner={result.profile.username} Heading={Section} />
      <Reveal>
        <Card className="p-6 sm:p-8" data-print-avoid-break>
          <SectionLabel as={Section} index="06">
            Top repositories
          </SectionLabel>
          <p className="-mt-2 mb-4 text-xs text-muted-foreground">Ranked by how much evidence each contributes, not by recency or stars.</p>
          {result.repositories.length > 0 ? (
            <ul className="divide-y divide-border">
              {result.repositories.map((repository) => {
                const discount = CLASSIFICATION_LABELS[repository.classification];
                return (
                  <li key={repository.url} className="py-4 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <a href={repository.url} target="_blank" rel="noreferrer" className="group inline-flex items-center gap-1 font-mono text-sm font-medium hover:text-primary">
                        {repository.name}
                        <ArrowUpRight aria-hidden="true" className="size-3.5 text-subtle-foreground group-hover:text-primary" />
                      </a>
                      {discount && (
                        <Badge variant="warning" title={repository.reasons.join("; ")}>
                          {discount} · counted at {Math.round(repository.weight * 100)}%
                        </Badge>
                      )}
                      <span className="ml-auto flex items-center gap-3 font-mono text-xs text-subtle-foreground">
                        {repository.language && <span>{repository.language}</span>}
                        <span className="inline-flex items-center gap-1">
                          <Star aria-hidden="true" className="size-3" />
                          <span className="sr-only">Stars:</span>
                          {repository.stars.toLocaleString()}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <GitFork aria-hidden="true" className="size-3" />
                          <span className="sr-only">Forks:</span>
                          {repository.forks.toLocaleString()}
                        </span>
                      </span>
                    </div>
                    {repository.description && <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{repository.description}</p>}
                    {repository.technologies.length > 0 && (
                      <p className="mt-2 flex flex-wrap gap-1.5">
                        {repository.technologies.map((technology) => (
                          <Badge key={technology}>{technology}</Badge>
                        ))}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No original public repositories to show.</p>
          )}
        </Card>
      </Reveal>

      <Card className="p-6 sm:p-8" data-print-avoid-break>
        <SectionLabel as={Section} index="07">
          Every inspected repository
        </SectionLabel>
        <p className="-mt-2 mb-4 text-xs text-muted-foreground">Commits, how much of the code is theirs, and whether it has tests and CI.</p>
        <ProjectsGrid projects={result.projects} languages={languagesByRepo} />
      </Card>
    </>
  );
}
