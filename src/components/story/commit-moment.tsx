import { GitCommitHorizontal } from "lucide-react";
import { CodeView } from "@/components/report/proof/code-view";
import { Reveal } from "@/components/ui/reveal";
import type { ChapterCommit } from "@/lib/origin-story";
import { snippetUrl } from "@/lib/proof";
import { cn } from "@/lib/utils";
import { formatDay } from "@/lib/wrapped";
import { STORY_LINK } from "./story-link";

/**
 * The commit a milestone happened in: its own message, and the lines that
 * show what arrived. The code is always in the page; with motion allowed it
 * types itself in the first time it scrolls into view (`.commit-code`).
 */
export function CommitMomentView({ commit, date, added, repoUrl }: { commit: ChapterCommit; date: string; /** What it added, when that is only part of the chapter. */ added: string[]; repoUrl: string | null }) {
  const { moment, oid } = commit;
  const snippet = moment?.snippet ?? null;
  const stamp = (
    <>
      <GitCommitHorizontal aria-hidden="true" className="size-3.5 shrink-0" />
      <span className="font-mono">{oid.slice(0, 7)}</span>
      <span>{formatDay(date, true)}</span>
    </>
  );
  return (
    <div className="mt-4 border-t border-border pt-4" data-testid="commit-moment">
      {moment?.message && (
        <p className="text-sm font-medium [overflow-wrap:anywhere]" data-testid="commit-message">
          &ldquo;{moment.message}&rdquo;
        </p>
      )}
      <p className="mt-1 flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
        {repoUrl ? (
          <a href={`${repoUrl}/commit/${oid}`} target="_blank" rel="noreferrer" className={cn(STORY_LINK, "gap-1.5 text-accent hover:underline")}>
            {stamp}
            <span className="sr-only">(opens the commit on GitHub)</span>
          </a>
        ) : (
          <span className="inline-flex min-h-6 items-center gap-1.5">{stamp}</span>
        )}
        {added.length > 0 && <span>Added {added.join(" and ")}</span>}
      </p>
      {snippet && repoUrl && (
        <Reveal className="commit-code mt-3">
          <CodeView snippet={{ ...snippet, kind: "file", reason: "", url: snippetUrl(repoUrl, oid, { ...snippet, kind: "file" }) }} scrollLabel={`Code from ${snippet.path}`} />
        </Reveal>
      )}
    </div>
  );
}
