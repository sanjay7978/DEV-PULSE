import type { AnalysisResult } from "@/types";

/** Heading levels for a report embedded as the page (h1 name) or inside one (h2 name). */
export interface HubSectionProps {
  result: AnalysisResult;
  Section: "h2" | "h3";
  Sub: "h3" | "h4";
}

/** A section heading inside a report card: plain sentence case, no numbering (the sections aren't a sequence). */
export function SectionLabel({ as: Tag, children }: { index?: string; as: "h2" | "h3"; children: React.ReactNode }) {
  return <Tag className="mb-4 text-base font-semibold tracking-tight">{children}</Tag>;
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
