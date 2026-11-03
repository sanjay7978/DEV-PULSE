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
import { ContributionGraph } from "../contribution-graph";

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
        <div className="min-w-0">
          <div className="p-6 sm:p-8">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-5">
              {/* Round avatar with a hairline border, as on a GitHub profile. */}
              <Image src={profile.avatarUrl} alt="" width={88} height={88} className="size-20 shrink-0 rounded-full border border-border bg-muted object-cover sm:size-[88px]" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Name id="report-name" className="text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
                    {profile.name ?? profile.username}
                  </Name>
                  {result.experienceLevel !== "Unavailable" && <Badge variant="accent">{result.experienceLevel}</Badge>}
                </div>
                <a href={profile.url} target="_blank" rel="noreferrer" className="mt-0.5 inline-flex items-center gap-1 font-mono text-base text-muted-foreground hover:text-accent">
                  {profile.username}
                  <ExternalLink aria-hidden="true" className="size-3.5" />
                  <span className="sr-only">(opens GitHub profile)</span>
                </a>
              </div>
            </div>
            {profile.bio && <p className="mt-4 max-w-2xl text-sm text-muted-foreground">{profile.bio}</p>}

            <p className="mt-5 max-w-3xl text-base leading-7 sm:text-[17px]">{result.summary}</p>

            <dl className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3" data-testid="headline-facts">
              {headlineFacts(result).map((fact) => (
                <div key={fact.id} className="rounded-md border border-border px-4 py-3">
                  <dt className="text-xs text-muted-foreground">{fact.label}</dt>
                  <dd className="mt-1 text-3xl font-semibold leading-none tracking-tight tabular-nums">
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

            {/* The real contribution calendar from GitHub. */}
            <div className="mt-6 rounded-md border border-border p-4">
              <ContributionGraph activity={result.activity} />
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-border pt-5 text-xs text-subtle-foreground">
              <span className="inline-flex items-center gap-1.5 font-mono">
                Analyzed <time dateTime={result.meta.analyzedAt}>{analyzedAt.toLocaleDateString("en-US", { dateStyle: "medium" })}</time>
                {result.meta.cached && " (cached)"}
                <span aria-hidden="true">·</span>v{result.scoring.version}
              </span>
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
        </div>

        <div className="flex flex-col items-center justify-center gap-3 border-t border-border bg-muted/40 p-6 sm:p-8 lg:border-l lg:border-t-0">
          <ScorePanel result={result} initialRole={initialRole} syncUrl={shareable} />
        </div>
      </div>
    </Card>
  );
}
