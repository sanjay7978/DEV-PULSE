import { ExternalLink, FileCheck, Swords, Trophy } from "lucide-react";
import Image from "next/image";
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
import { ShareMenu } from "../share-menu";
import { RecruiterLinks } from "@/components/brief/recruiter-links";
import type { AchievementSummary } from "@/lib/achievements";
import Link from "next/link";
import { ActivityBanner } from "./activity-banner";

/**
 * The report's top card: who, the score (first on phones, beside the rest on
 * wide screens), the summary, three headline numbers, a short action row (Share ▾, PDF, Challenge, Check a resume) and the score, which is
 * the one animated moment. The playful extras live in `Experiences` below.
 */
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
    <Card className="overflow-hidden">
      <div className="grid lg:grid-cols-[1fr_22rem] lg:grid-rows-[auto_1fr]">
        <div className="min-w-0">
          <ActivityBanner days={result.activity?.days ?? null} />
          <div className="px-6 pb-5 sm:px-8">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:gap-6">
              {/* A GitHub-style round avatar with a contribution-green ring. */}
              <span className="relative -mt-12 block w-fit shrink-0 rounded-full bg-primary p-[2px] sm:-mt-14">
                <Image src={profile.avatarUrl} alt="" width={112} height={112} className="size-24 rounded-full border-4 border-card bg-muted object-cover sm:size-28" />
              </span>
              <div className="min-w-0 flex-1 sm:pt-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Name id="report-name" className="text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
                    {profile.name ?? profile.username}
                  </Name>
                  <a
                    href="#achievements"
                    className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-xs font-medium text-muted-foreground transition-colors hover:border-border-strong hover:text-foreground"
                    data-testid="achievements-chip"
                    data-print-hide
                  >
                    <Trophy aria-hidden="true" className="size-3 text-[var(--star-3)]" />
                    {badges.unlocked} / {badges.total} badges
                  </a>
                </div>
                <a href={profile.url} target="_blank" rel="noreferrer" className="mt-0.5 inline-flex items-center gap-1 font-mono text-base text-muted-foreground hover:text-accent">
                  {profile.username}
                  <ExternalLink aria-hidden="true" className="size-3.5" />
                  <span className="sr-only">(opens GitHub profile)</span>
                </a>
              </div>
            </div>
          </div>
        </div>

        <div className="relative flex flex-col items-center justify-center gap-3 overflow-hidden border-t border-border bg-muted/30 p-6 sm:p-8 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:border-l lg:border-t-0">
          <ScorePanel result={result} initialRole={initialRole} syncUrl={shareable} />
        </div>

        <div className="min-w-0 border-t border-border lg:col-start-1 lg:border-t-0">
          <div className="px-6 pb-6 pt-5 sm:px-8 sm:pb-8 lg:pt-0">
            {profile.bio && <p className="mb-5 max-w-2xl text-sm text-muted-foreground">{profile.bio}</p>}

            <p className="max-w-3xl text-base leading-7 sm:text-[17px]">{result.summary}</p>

            <dl className="mt-6 grid grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-3" data-testid="headline-facts">
              {headlineFacts(result).map((fact) => (
                <div key={fact.id} className="flex items-baseline justify-between gap-3 rounded-lg bg-muted/50 px-4 py-2.5 sm:block sm:py-3">
                  <dt className="text-xs text-muted-foreground">{fact.label}</dt>
                  <dd className="font-display text-2xl leading-none tabular-nums sm:mt-1.5 sm:text-4xl">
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

            <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-border pt-5">
              <span className="text-xs text-subtle-foreground">
                Analyzed <time dateTime={result.meta.analyzedAt}>{analyzedAt.toLocaleDateString("en-US", { dateStyle: "medium", timeZone: "UTC" })}</time>
                {result.meta.cached && " (cached)"}, scoring v{result.scoring.version}
              </span>
              <span className="flex flex-wrap items-center gap-2 sm:ml-auto" data-print-hide>
                {shareable && <ShareMenu path={`/report/${profile.username.toLowerCase()}`} recruiter={tools} />}
                <PrintButton fileName={`DevPulse report - ${profile.name ?? profile.username}`} />
                {shareable && (
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/compare?mode=battle&a=${encodeURIComponent(profile.username)}`} data-testid="challenge-button">
                      <Swords aria-hidden="true" className="size-4" />
                      Challenge someone
                    </Link>
                  </Button>
                )}
                {tools && (
                  <Button asChild variant="outline" size="sm">
                    <a href="#resume">
                      <FileCheck aria-hidden="true" className="size-4" />
                      Check a resume
                    </a>
                  </Button>
                )}
              </span>
              {shareable && <EmbedBadge username={profile.username} trigger={false} />}
              {shareable && <ReadmeCards username={profile.username} trigger={false} />}
              {shareable && tools && <RecruiterLinks username={profile.username} />}
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}
