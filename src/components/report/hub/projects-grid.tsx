"use client";

import { ArrowUpRight, CircleCheck, GitCommitHorizontal, UserRound, Workflow } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Reveal } from "@/components/ui/reveal";
import type { AnalysisResult } from "@/lib/schemas";
import { cn } from "@/lib/utils";
import { ProofButton } from "../proof/proof-context";
import { XrayButton } from "../xray/xray-context";
import { FOCUS_PROJECT_EVENT } from "./report-tabs";

type Project = AnalysisResult["projects"][number];

const FILTERS = [
  { id: "all", label: "All", test: () => true },
  { id: "own", label: "Mostly their code", test: (project: Project) => project.authoredShare !== null && project.authoredShare >= 0.75 },
  { id: "tests", label: "With tests", test: (project: Project) => project.practices.tests },
  { id: "ci", label: "With CI", test: (project: Project) => project.practices.ci },
] as const;

const CLASSIFICATION: Partial<Record<Project["classification"], string>> = {
  tutorial: "Tutorial / boilerplate",
  "low-authorship": "Mostly others' commits",
  fork: "Fork",
  empty: "Empty",
};

const MAX_TECH = 5;
const monthYear = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" }) : null);

/** Every repository the analysis inspected, as cards with the evidence behind each one. */
export function ProjectsGrid({ projects, languages }: { projects: Project[]; languages: Record<string, string[]> }) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all");
  const [focused, setFocused] = useState<string | null>(null);
  const visible = projects.filter(FILTERS.find((item) => item.id === filter)!.test);

  // The constellation asks for a repo: show every card, scroll to it, and highlight it briefly.
  useEffect(() => {
    let timer: number | undefined;
    const onFocus = (event: Event) => {
      const name = String((event as CustomEvent<unknown>).detail ?? "");
      if (!projects.some((project) => project.name === name)) return;
      setFilter("all");
      setFocused(name);
      requestAnimationFrame(() =>
        requestAnimationFrame(() => document.getElementById(`project-${name}`)?.scrollIntoView({ behavior: "smooth", block: "center" })),
      );
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setFocused(null), 2400);
    };
    window.addEventListener(FOCUS_PROJECT_EVENT, onFocus);
    return () => {
      window.removeEventListener(FOCUS_PROJECT_EVENT, onFocus);
      window.clearTimeout(timer);
    };
  }, [projects]);

  if (projects.length === 0) return <p className="text-sm text-muted-foreground">No repositories with code to show.</p>;

  return (
    <div>
      <div role="group" aria-label="Filter repositories" className="mb-5 flex flex-wrap gap-2" data-print-hide>
        {FILTERS.map((item) => {
          const count = projects.filter(item.test).length;
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={filter === item.id}
              onClick={() => setFilter(item.id)}
              className={cn(
                "rounded-full border px-3 py-1 text-xs transition-colors",
                filter === item.id ? "border-primary bg-primary-soft text-primary" : "border-border text-muted-foreground hover:border-border-strong hover:text-foreground",
              )}
            >
              {item.label} <span className="font-mono tabular-nums opacity-70">{count}</span>
            </button>
          );
        })}
      </div>

      {visible.length === 0 ? (
        <p className="text-sm text-muted-foreground">No repositories match this filter.</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="projects-grid" data-print-projects>
          {visible.map((project, index) => {
            const discount = CLASSIFICATION[project.classification];
            const share = project.authoredShare === null ? null : Math.round(project.authoredShare * 100);
            const language = languages[project.name]?.[0];
            return (
              <Reveal as="li" key={project.name} delay={(index % 3) * 70} className="h-full">
                <article
                  id={`project-${project.name}`}
                  className={cn(
                    "group flex h-full scroll-mt-24 flex-col rounded-xl border border-border bg-card p-4 transition-[transform,border-color,box-shadow] duration-200 hover:-translate-y-0.5 hover:border-border-strong hover:shadow-md",
                    focused === project.name && "border-primary ring-2 ring-primary/40",
                  )}
                  data-testid="project-card"
                  data-focused={focused === project.name || undefined}
                >
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="min-w-0 break-words font-mono text-sm font-medium">
                      <a href={project.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-primary">
                        {project.name}
                        <ArrowUpRight aria-hidden="true" className="size-3.5 shrink-0 text-subtle-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-primary" />
                      </a>
                    </h4>
                    {language && <span className="shrink-0 font-mono text-[11px] text-subtle-foreground">{language}</span>}
                  </div>
                  {discount && (
                    <Badge variant="warning" className="mt-2 self-start">
                      {discount}
                    </Badge>
                  )}
                  {project.description && <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">{project.description}</p>}
                  {project.technologies.length > 0 && (
                    <p className="mt-3 flex flex-wrap gap-1.5">
                      {project.technologies.slice(0, MAX_TECH).map((technology) => (
                        <Badge key={technology} variant="accent">
                          {technology}
                        </Badge>
                      ))}
                      {project.technologies.length > MAX_TECH && <Badge variant="outline">+{project.technologies.length - MAX_TECH}</Badge>}
                    </p>
                  )}
                  <dl className="mt-auto flex flex-wrap gap-x-3 gap-y-1 pt-4 text-xs text-muted-foreground">
                    {project.commits !== null && (
                      <div className="inline-flex items-center gap-1">
                        <dt className="sr-only">Commits</dt>
                        <GitCommitHorizontal aria-hidden="true" className="size-3.5" />
                        <dd className="tabular-nums">
                          {project.commits.toLocaleString("en-US")} {project.commits === 1 ? "commit" : "commits"}
                        </dd>
                      </div>
                    )}
                    {share !== null && (
                      <div className="inline-flex items-center gap-1">
                        <dt className="sr-only">Their share of commits</dt>
                        <UserRound aria-hidden="true" className="size-3.5" />
                        <dd className="tabular-nums">{share}% theirs</dd>
                      </div>
                    )}
                    {project.practices.tests && (
                      <div className="inline-flex items-center gap-1 text-primary">
                        <dt className="sr-only">Automated tests</dt>
                        <CircleCheck aria-hidden="true" className="size-3.5" />
                        <dd>Tests</dd>
                      </div>
                    )}
                    {project.practices.ci && (
                      <div className="inline-flex items-center gap-1 text-primary">
                        <dt className="sr-only">Continuous integration</dt>
                        <Workflow aria-hidden="true" className="size-3.5" />
                        <dd>CI</dd>
                      </div>
                    )}
                    {monthYear(project.pushedAt) && (
                      <div className="ml-auto">
                        <dt className="sr-only">Last push</dt>
                        <dd>{monthYear(project.pushedAt)}</dd>
                      </div>
                    )}
                  </dl>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <ProofButton target={{ repo: project.name }} variant="button" label="Show me the code" />
                    <XrayButton repo={project.name} compact />
                  </div>
                </article>
              </Reveal>
            );
          })}
        </ul>
      )}
    </div>
  );
}
