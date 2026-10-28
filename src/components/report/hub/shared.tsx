import type { AnalysisResult } from "@/types";

/** Heading levels for a report embedded as the page (h1 name) or inside one (h2 name). */
export interface HubSectionProps {
  result: AnalysisResult;
  Section: "h2" | "h3";
  Sub: "h3" | "h4";
}

export function SectionLabel({ index, as: Tag, children }: { index: string; as: "h2" | "h3"; children: React.ReactNode }) {
  return (
    <Tag className="mb-4 flex items-center gap-3 font-mono text-[11px] font-normal uppercase tracking-[0.18em] text-subtle-foreground">
      <span className="text-primary" aria-hidden="true">
        {index}
      </span>
      <span className="h-px w-6 bg-border-strong" aria-hidden="true" />
      {children}
    </Tag>
  );
}

export function RepoLink({ owner, repo }: { owner: string; repo: string }) {
  return (
    <a
      href={`https://github.com/${owner}/${repo}`}
      target="_blank"
      rel="noreferrer"
      className="font-mono text-xs text-muted-foreground underline decoration-border-strong underline-offset-2 hover:text-primary"
    >
      {repo}
    </a>
  );
}
