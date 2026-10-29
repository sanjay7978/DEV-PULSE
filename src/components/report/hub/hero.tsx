import { ExternalLink, FileCheck } from "lucide-react";
import Image from "next/image";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CountUp } from "@/components/ui/count-up";
import type { RoleId } from "@/engine/roles";
import { headlineFacts } from "@/lib/headline-facts";
import type { AnalysisResult } from "@/types";
import { EmbedBadge } from "../embed-badge";
import { PrintButton } from "../print-button";
import { ScorePanel } from "../score-panel";
import { ShareButton } from "../share-button";
import { WrappedButton } from "../../wrapped/wrapped-button";

/** The report's top card: who, the summary, three headline numbers, actions, and the animated score. */
export function Hero({
  result,
  Name,
  shareable,
  initialRole,
  tools,
}: {
  result: AnalysisResult;
  Name: "h1" | "h2";
  shareable: boolean;
  initialRole: RoleId;
  /** Signed-in tools are available (shows "Check a resume"). */
  tools: boolean;
}) {
  const { profile, repoStats } = result;
  const analyzedAt = new Date(result.meta.analyzedAt);
  const discounted = repoStats.tutorial + repoStats.lowAuthorship;

  return (
    <Card className="overflow-hidden">
      <div className="grid lg:grid-cols-[1fr_22rem]">
        <div className="p-6 sm:p-8">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
            <Image src={profile.avatarUrl} alt="" width={88} height={88} className="size-20 shrink-0 rounded-lg border border-border bg-muted object-cover sm:size-[88px]" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <Name id="report-name" className="font-display text-4xl leading-tight tracking-tight sm:text-5xl">
                  {profile.name ?? profile.username}
                </Name>
                {result.experienceLevel !== "Unavailable" && <Badge variant="accent">{result.experienceLevel}</Badge>}
              </div>
              <a href={profile.url} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 font-mono text-sm text-muted-foreground hover:text-primary">
                @{profile.username}
                <ExternalLink aria-hidden="true" className="size-3.5" />
                <span className="sr-only">(opens GitHub profile)</span>
              </a>
              {profile.bio && <p className="mt-3 max-w-2xl text-sm text-muted-foreground">{profile.bio}</p>}
            </div>
          </div>

          <p className="mt-6 max-w-3xl text-base leading-7 sm:text-lg">{result.summary}</p>

          <dl className="mt-6 grid grid-cols-1 gap-x-6 gap-y-4 border-t border-border pt-5 sm:grid-cols-3" data-testid="headline-facts">
            {headlineFacts(result).map((fact) => (
              <div key={fact.id}>
                <dt className="font-mono text-[11px] uppercase tracking-wider text-subtle-foreground">{fact.label}</dt>
                <dd className="mt-1 font-display text-4xl leading-none tabular-nums">
                  {fact.id === "language" ? (
                    fact.text
                  ) : (
                    <>
                      <CountUp value={fact.value} />
                      {fact.id === "activity" && <span className="ml-1 font-mono text-sm text-subtle-foreground">/ {fact.of}</span>}
                    </>
                  )}
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 font-mono text-xs text-subtle-foreground" data-testid="repo-counts">
            {profile.publicRepos.toLocaleString("en-US")} public repos · {discounted} discounted · {repoStats.forks} {repoStats.forks === 1 ? "fork" : "forks"} · {repoStats.empty} empty
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3 text-xs text-subtle-foreground">
            <span>
              Analyzed <time dateTime={result.meta.analyzedAt}>{analyzedAt.toLocaleDateString("en-US", { dateStyle: "medium" })}</time>
              {result.meta.cached && " (cached)"}
            </span>
            <span aria-hidden="true">·</span>
            <span>Scoring v{result.scoring.version}</span>
            <span className="ml-auto flex flex-wrap items-center gap-2" data-print-hide>
              <WrappedButton />
              <PrintButton fileName={`DevPulse report - ${profile.name ?? profile.username}`} />
              {shareable && <EmbedBadge username={profile.username} />}
              {shareable && <ShareButton path={`/report/${profile.username.toLowerCase()}`} />}
              {tools && (
                <Button asChild variant="outline" size="sm">
                  <a href="#resume">
                    <FileCheck aria-hidden="true" className="size-4" />
                    Check a resume
                  </a>
                </Button>
              )}
            </span>
          </div>
        </div>

        <div className="flex flex-col items-center justify-center gap-3 border-t border-border bg-muted/50 p-6 sm:p-8 lg:border-l lg:border-t-0">
          <ScorePanel result={result} initialRole={initialRole} syncUrl={shareable} />
        </div>
      </div>
    </Card>
  );
}
