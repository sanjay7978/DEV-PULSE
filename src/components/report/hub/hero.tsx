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
import { ReadmeCards } from "../readme-cards";
import { PrintButton } from "../print-button";
import { ScorePanel } from "../score-panel";
import { ShareButton } from "../share-button";
import { WrappedButton } from "../../wrapped/wrapped-button";
import { SymphonyButton } from "../../symphony/symphony-button";
import { CardButton } from "../../card/card-button";
import { RoastButton } from "../../roast/roast-button";
import type { AchievementSummary } from "@/lib/achievements";
import { Milestone, Swords, Trophy } from "lucide-react";
import Link from "next/link";
import { ActivityBanner } from "./activity-banner";

/** The report's top card: who, the summary, three headline numbers, actions, and the animated score. */
export function Hero({
  result,
  Name,
  shareable,
  initialRole,
  tools,
  badges,
}: {
  result: AnalysisResult;
  Name: "h1" | "h2";
  shareable: boolean;
  initialRole: RoleId;
  /** Signed-in tools are available (shows "Check a resume"). */
  tools: boolean;
  /** Achievement points, for the badge chip. */
  badges: AchievementSummary;
}) {
  const { profile, repoStats } = result;
  const analyzedAt = new Date(result.meta.analyzedAt);
  const discounted = repoStats.tutorial + repoStats.lowAuthorship;

  return (
    <Card className="overflow-hidden shadow-[var(--shadow-glow)]">
      <div className="grid lg:grid-cols-[1fr_22rem]">
        <div className="min-w-0">
          <ActivityBanner days={result.activity?.days ?? null} />
          <div className="px-6 pb-6 sm:px-8 sm:pb-8">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:gap-6">
              {/* A GitHub-style round avatar with a contribution-green ring. */}
              <span className="relative -mt-12 block w-fit shrink-0 rounded-full sm:-mt-14 bg-gradient-to-br from-[var(--contrib-4)] via-primary to-accent p-[3px] shadow-[0_0_32px_-8px_var(--primary)]">
                <Image src={profile.avatarUrl} alt="" width={112} height={112} className="size-24 rounded-full border-4 border-card bg-muted object-cover sm:size-28" />
              </span>
              <div className="min-w-0 flex-1 sm:pt-4">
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
                <div key={fact.id} className="rounded-lg border border-border bg-background/40 px-4 py-3">
                  <dt className="font-mono text-[11px] uppercase tracking-wider text-subtle-foreground">{fact.label}</dt>
                  <dd className="mt-1.5 font-display text-4xl leading-none tabular-nums">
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

            <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-border pt-5 text-xs text-subtle-foreground">
              <span className="inline-flex items-center gap-1.5 font-mono">
                <span aria-hidden="true" className="size-2 rounded-full bg-primary shadow-[0_0_8px_var(--primary)]" />
                Analyzed <time dateTime={result.meta.analyzedAt}>{analyzedAt.toLocaleDateString("en-US", { dateStyle: "medium" })}</time>
                {result.meta.cached && " (cached)"}
                <span aria-hidden="true">·</span>v{result.scoring.version}
              </span>
              <span className="ml-auto flex flex-wrap items-center gap-2" data-print-hide>
                <WrappedButton />
                <SymphonyButton />
                <Link
                  href={shareable ? `/report/${profile.username.toLowerCase()}/story` : "/story/sample"}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-card px-3 text-xs font-semibold transition-colors hover:border-[var(--contrib-4)]"
                  data-testid="story-button"
                >
                  <Milestone aria-hidden="true" className="size-3.5 text-primary" />
                  Origin story
                </Link>
                <CardButton />
                <RoastButton />
                <a
                  href="#achievements"
                  className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-card px-3 text-xs font-semibold transition-colors hover:border-[var(--star-3)]"
                  data-testid="achievements-chip"
                >
                  <Trophy aria-hidden="true" className="size-3.5 text-[var(--star-3)]" />
                  {badges.unlocked} / {badges.total} badges
                </a>
                <PrintButton fileName={`DevPulse report - ${profile.name ?? profile.username}`} />
                {shareable && <ReadmeCards username={profile.username} />}
                {shareable && (
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/versus?a=${encodeURIComponent(profile.username)}`} data-testid="challenge-button">
                      <Swords aria-hidden="true" className="size-4" />
                      Challenge someone
                    </Link>
                  </Button>
                )}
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

        <div className="relative flex flex-col items-center justify-center gap-3 overflow-hidden border-t border-border bg-gradient-to-b from-muted/60 to-card p-6 sm:p-8 lg:border-l lg:border-t-0">
          <div aria-hidden="true" className="pointer-events-none absolute -top-24 left-1/2 size-64 -translate-x-1/2 rounded-full bg-primary/15 blur-3xl" />
          <ScorePanel result={result} initialRole={initialRole} syncUrl={shareable} />
        </div>
      </div>
    </Card>
  );
}
