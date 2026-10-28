import Image from "next/image";
import { AlertTriangle, ArrowUpRight, Check, ExternalLink, FileCheck, GitFork, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { AnalysisResult } from "@/types";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { ScoreBreakdown } from "./score-breakdown";
import type { RoleId } from "@/engine/roles";
import { sortedLanguages } from "@/lib/languages";
import { improvementPlan } from "@/lib/improvement-plan";
import { InterviewQuestions } from "./interview-questions";
import { JobMatch } from "./job-match";
import { EmbedBadge } from "./embed-badge";
import { NextSteps } from "./next-steps";
import { ProfileChat } from "./profile-chat";
import { ScoreHistory } from "./score-history";
import { PrintButton } from "./print-button";
import { ScorePanel } from "./score-panel";
import { ShareButton } from "./share-button";
import { LazySkillRadar } from "./lazy-skill-radar";
import { ResumeChecker } from "@/components/resume/resume-checker";
import { CountUp } from "@/components/ui/count-up";
import { ProjectsGrid } from "./hub/projects-grid";
import { ReportTabs, type TabPanel } from "./hub/report-tabs";
import { SignInPrompt } from "./hub/sign-in-prompt";

const TECH_CATEGORY_LABELS: Record<keyof AnalysisResult["techByCategory"], string> = {
  frontend: "Frontend",
  backend: "Backend",
  database: "Data",
  devops: "DevOps",
  ai: "AI / ML",
  testing: "Testing",
};

const CLASSIFICATION_LABELS: Record<AnalysisResult["repositories"][number]["classification"], string | null> = {
  original: null,
  tutorial: "Tutorial / boilerplate",
  "low-authorship": "Mostly others' commits",
  fork: "Fork",
  empty: "Empty",
};

const SOURCE_LABELS: Record<AnalysisResult["insightsSource"], string> = {
  gemini: "Google Gemini",
  openrouter: "OpenRouter",
  rules: "DevPulse rules (no AI)",
};

function SectionLabel({ index, as: Tag, children }: { index: string; as: "h2" | "h3"; children: React.ReactNode }) {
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

function RepoLink({ owner, repo }: { owner: string; repo: string }) {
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

interface ReportProps {
  result: AnalysisResult;
  /** Shows the share button; off for the static demo. */
  shareable?: boolean;
  /** Heading level of the person's name (h1 on the report page, h2 when embedded). */
  headingLevel?: "h1" | "h2";
  /** Role weighting to show first (from ?role=). */
  initialRole?: RoleId;
  /** Show the signed-in tools: job-description match, profile chat, and interview questions. */
  interviewQuestions?: boolean;
  /** Show score history (fetched client-side); off for the static demo. */
  history?: boolean;
  /** Whether the viewer is signed in; changes what locked tabs offer on the static demo. */
  viewerSignedIn?: boolean;
}

/**
 * The full developer report: a hero with the score, then tabs (overview,
 * skills, projects, and the signed-in tools). Pure presentation: used by the
 * dashboard, the public /report/[username] page, and the landing-page demo.
 */
export function Report({
  result,
  shareable = true,
  headingLevel = "h2",
  initialRole = "general",
  interviewQuestions = false,
  history = true,
  viewerSignedIn = interviewQuestions,
}: ReportProps) {
  const { profile, repoStats, insights } = result;
  const owner = profile.username;
  // Keep a valid heading outline whether the report is the page (h1) or embedded (h2).
  const Name = headingLevel;
  const Section = headingLevel === "h1" ? "h2" : "h3";
  const Sub = headingLevel === "h1" ? "h3" : "h4";
  const languages = sortedLanguages(result.languageShare).filter(([, share]) => share >= 1).slice(0, 6);
  const mentionedOnly = result.technologies.filter((technology) => technology.strength === "weak");
  const techGroups = (Object.entries(result.techByCategory) as Array<[keyof AnalysisResult["techByCategory"], string[]]>).filter(
    ([, names]) => names.length > 0,
  );
  const languagesByRepo: Record<string, string[]> = {};
  for (const technology of result.technologies) {
    if (technology.category !== "language" || technology.strength !== "strong") continue;
    for (const repo of technology.repos) (languagesByRepo[repo] ??= []).push(technology.name);
  }
  const analyzedAt = new Date(result.meta.analyzedAt);
  const hasActivityCalendar = !result.scoring.categories
    .find((category) => category.id === "activity")
    ?.signals.some((signal) => signal.evidence.some((item) => item.detail.includes("calendar unavailable")));

  return (
    <article aria-labelledby="report-name" className="space-y-6">
      {/* Profile and score */}
      <Card className="overflow-hidden">
        <div className="grid lg:grid-cols-[1fr_22rem]">
          <div className="p-6 sm:p-8">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
              <Image
                src={profile.avatarUrl}
                alt=""
                width={88}
                height={88}
                className="size-20 shrink-0 rounded-lg border border-border bg-muted object-cover sm:size-[88px]"
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Name id="report-name" className="font-display text-4xl leading-tight tracking-tight sm:text-5xl">
                    {profile.name ?? profile.username}
                  </Name>
                  {result.experienceLevel !== "Unavailable" && <Badge variant="accent">{result.experienceLevel}</Badge>}
                </div>
                <a
                  href={profile.url}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1 inline-flex items-center gap-1 font-mono text-sm text-muted-foreground hover:text-primary"
                >
                  @{profile.username}
                  <ExternalLink aria-hidden="true" className="size-3.5" />
                  <span className="sr-only">(opens GitHub profile)</span>
                </a>
                {profile.bio && <p className="mt-3 max-w-2xl text-sm text-muted-foreground">{profile.bio}</p>}
              </div>
            </div>

            <p className="mt-6 max-w-3xl text-base leading-7 sm:text-lg">{result.summary}</p>

            <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-border pt-5 sm:grid-cols-4">
              {(
                [
                  ["Public repos", <CountUp key="public" value={profile.publicRepos} />],
                  ["Original", <CountUp key="original" value={repoStats.original} />],
                  ["Discounted", <CountUp key="discounted" value={repoStats.tutorial + repoStats.lowAuthorship} />],
                  ["Forks / empty", `${repoStats.forks} / ${repoStats.empty}`],
                ] as const
              ).map(([label, value]) => (
                <div key={label}>
                  <dt className="font-mono text-[11px] uppercase tracking-wider text-subtle-foreground">{label}</dt>
                  <dd className="mt-1 font-mono text-xl tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>

            <div className="mt-6 flex flex-wrap items-center gap-3 text-xs text-subtle-foreground">
              <span>
                Analyzed <time dateTime={result.meta.analyzedAt}>{analyzedAt.toLocaleDateString("en-US", { dateStyle: "medium" })}</time>
                {result.meta.cached && " (cached)"}
              </span>
              <span aria-hidden="true">·</span>
              <span>Scoring v{result.scoring.version}</span>
              <span className="ml-auto flex flex-wrap gap-2" data-print-hide>
                <PrintButton fileName={`DevPulse report - ${profile.name ?? profile.username}`} />
                {shareable && <EmbedBadge username={profile.username} />}
                {shareable && <ShareButton path={`/report/${profile.username.toLowerCase()}`} />}
                {interviewQuestions && (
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

      {repoStats.original === 0 && (
        <div role="status" className="flex items-start gap-3 rounded-lg border border-border bg-muted p-4 text-sm">
          <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" />
          <p>
            No original public repositories were found{repoStats.total > 0 ? " (only forks or empty repositories)" : ""}. The score reflects only what is publicly
            visible; private work isn&apos;t included.
          </p>
        </div>
      )}

      {!result.aiInsightsAvailable && (
        <div role="status" className="flex items-start gap-3 rounded-lg border border-warning/30 bg-warning-soft p-4 text-sm text-warning">
          <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <p>
            AI insights weren&apos;t available for this analysis, so the written insights below come from DevPulse&apos;s scoring rules. The score and evidence are complete.
          </p>
        </div>
      )}

      <ReportTabs
        syncHash={shareable}
        panels={
          [
            {
              id: "overview",
              content: (
                <>
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        {/* 01 — Insights */}
        <Card className="p-6 sm:p-8" data-print-avoid-break>
          <SectionLabel as={Section} index="01">Insights</SectionLabel>

          <Sub className="text-sm font-semibold">Demonstrated strengths</Sub>
          {insights.strengths.length > 0 ? (
            <ul className="mt-3 space-y-4">
              {insights.strengths.map((strength) => (
                <li key={strength.text} className="flex gap-3">
                  <Check aria-hidden="true" className="mt-1 size-4 shrink-0 text-primary" />
                  <div>
                    <p className="text-sm leading-6">{strength.text}</p>
                    <p className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <span className="font-mono text-[10px] uppercase tracking-wider text-subtle-foreground">Evidence</span>
                      {strength.repos.map((repo) => (
                        <RepoLink key={repo} owner={owner} repo={repo} />
                      ))}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">No strengths with enough public evidence.</p>
          )}

          {insights.limitedEvidence.length > 0 && (
            <>
              <Sub className="mt-8 text-sm font-semibold">Limited public evidence</Sub>
              <p className="mt-1 text-xs text-muted-foreground">About what is visible on GitHub, not about ability.</p>
              <ul className="mt-3 space-y-2">
                {insights.limitedEvidence.map((item) => (
                  <li key={item} className="flex gap-3 text-sm text-muted-foreground">
                    <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-warning" />
                    {item}
                  </li>
                ))}
              </ul>
            </>
          )}

          {insights.projectInsights && (
            <>
              <Sub className="mt-8 text-sm font-semibold">Project briefing</Sub>
              <p className="mt-2 whitespace-pre-line text-sm leading-7 text-muted-foreground">{insights.projectInsights}</p>
            </>
          )}

          {(insights.recommendedRoles.length > 0 || insights.profileAssessment) && (
            <div className="mt-8 rounded-lg border border-border bg-muted/60 p-4">
              {insights.profileAssessment && <p className="text-sm">{insights.profileAssessment}</p>}
              {insights.recommendedRoles.length > 0 && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-subtle-foreground">Suggested roles</span>
                  {insights.recommendedRoles.map((role) => (
                    <Badge key={role} variant="outline">
                      {role}
                    </Badge>
                  ))}
                </div>
              )}
            </div>
          )}

          <p className="mt-6 text-xs text-subtle-foreground">Written by {SOURCE_LABELS[result.insightsSource]}. Claims are checked against detected evidence before display.</p>
        </Card>

        {/* 02 — Score evidence */}
        <Card className="p-6" data-print-avoid-break>
          <SectionLabel as={Section} index="02">How the score was built</SectionLabel>
          <ScoreBreakdown categories={result.scoring.categories} owner={owner} />
        </Card>
      </div>

      {/* 03 — Progress and next steps */}
      <Card className="p-6 sm:p-8" data-print-avoid-break>
        <SectionLabel as={Section} index="03">{history ? "Progress and next steps" : "Next steps to strengthen this profile"}</SectionLabel>
        <div className={history ? "grid gap-8 lg:grid-cols-[17rem_1fr]" : undefined}>
          {history && (
            <div className="lg:border-r lg:border-border lg:pr-8">
              <ScoreHistory
                username={profile.username}
                analyzedAt={result.meta.analyzedAt}
                categoryLabels={Object.fromEntries(result.scoring.categories.map((category) => [category.id, category.label]))}
              />
            </div>
          )}
          <div>
            {history && <p className="mb-4 font-mono text-[11px] uppercase tracking-[0.16em] text-subtle-foreground">Next steps to strengthen this profile</p>}
            <NextSteps actions={improvementPlan(result)} owner={owner} headingLevel={Sub} />
          </div>
        </div>
      </Card>

                </>
              ),
            },
            {
              id: "skills",
              content: (
                <div className="grid gap-6 lg:grid-cols-[22rem_1fr]">
        {/* 04 — Skills */}
        <Card className="p-6" data-print-avoid-break>
          <SectionLabel as={Section} index="04">Skill coverage</SectionLabel>
          <LazySkillRadar coverage={result.skillCoverage} />
          <p className="text-xs text-muted-foreground">Code-backed technologies per area; four or more counts as full coverage.</p>
          {languages.length > 0 && (
            <>
              <Sub className="mt-6 text-sm font-semibold">Languages</Sub>
              <ul className="mt-3 space-y-2">
                {languages.map(([language, share]) => (
                  <li key={language} className="text-xs">
                    <div className="flex justify-between">
                      <span>{language}</span>
                      <span className="font-mono tabular-nums text-muted-foreground">{share}%</span>
                    </div>
                    <div className="mt-1 h-1 rounded-full bg-muted" aria-hidden="true">
                      <div className="bar-grow h-full rounded-full bg-foreground/70" style={{ width: `${Math.max(2, share)}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
          {!hasActivityCalendar && (
            <p className="mt-6 text-xs text-muted-foreground">This profile hides its contribution calendar, so activity was estimated from repository pushes.</p>
          )}
        </Card>

        {/* 06 — Technology stack */}
      <Card className="p-6 sm:p-8" data-print-avoid-break>
        <SectionLabel as={Section} index="06">Technology stack</SectionLabel>
        {techGroups.length > 0 ? (
          <dl className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {techGroups.map(([category, names]) => (
              <div key={category}>
                <dt className="text-sm font-semibold">{TECH_CATEGORY_LABELS[category]}</dt>
                <dd className="mt-2 flex flex-wrap gap-1.5">
                  {names.map((name) => (
                    <Badge key={name} variant="accent">
                      {name}
                    </Badge>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="text-sm text-muted-foreground">No technologies with code evidence (dependencies, config files, or CI) were detected.</p>
        )}
        {mentionedOnly.length > 0 && (
          <p className="mt-6 border-t border-border pt-4 text-xs text-muted-foreground">
            <span className="font-medium text-foreground">Mentioned in READMEs or topics only, not scored: </span>
            {mentionedOnly.map((technology) => technology.name).join(", ")}
          </p>
        )}
      </Card>

                </div>
              ),
            },
            {
              id: "projects",
              content: (
                <>
        {/* 05 — Repositories */}
        <Card className="p-6 sm:p-8" data-print-avoid-break>
          <SectionLabel as={Section} index="05">Top repositories</SectionLabel>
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
                  <Card className="p-6 sm:p-8" data-print-avoid-break>
                    <SectionLabel as={Section} index="07">Every inspected repository</SectionLabel>
                    <p className="-mt-2 mb-4 text-xs text-muted-foreground">Commits, how much of the code is theirs, and whether it has tests and CI.</p>
                    <ProjectsGrid projects={result.projects} languages={languagesByRepo} />
                  </Card>
                </>
              ),
            },
            {
              id: "job-fit",
              locked: !interviewQuestions,
              content: interviewQuestions ? (
                <Card className="p-6 sm:p-8" data-print-avoid-break>
                  <JobMatch username={profile.username} owner={owner} headingLevel={Section} />
                </Card>
              ) : (
                <SignInPrompt tool="job-fit" signedIn={viewerSignedIn} />
              ),
            },
            {
              id: "resume",
              locked: !interviewQuestions,
              content: interviewQuestions ? (
                <Card className="p-6 sm:p-8" data-print-hide>
                  <ResumeChecker initialUsername={profile.username} />
                </Card>
              ) : (
                <SignInPrompt tool="resume" signedIn={viewerSignedIn} />
              ),
            },
            {
              id: "interview",
              locked: !interviewQuestions,
              content: interviewQuestions ? (
                <Card className="p-6 sm:p-8" data-print-avoid-break>
                  <InterviewQuestions username={profile.username} owner={owner} headingLevel={Section} />
                </Card>
              ) : (
                <SignInPrompt tool="interview" signedIn={viewerSignedIn} />
              ),
            },
            {
              id: "chat",
              locked: !interviewQuestions,
              content: interviewQuestions ? (
                <Card className="p-6 sm:p-8" data-print-hide>
                  <ProfileChat username={profile.username} owner={owner} headingLevel={Section} />
                </Card>
              ) : (
                <SignInPrompt tool="chat" signedIn={viewerSignedIn} />
              ),
            },
          ] satisfies TabPanel[]
        }
      />

      <p className="px-1 text-xs leading-5 text-subtle-foreground">
        DevPulse reports are automated assessments of public GitHub data only. They don&apos;t see private work, can&apos;t judge code quality line by line, and
        shouldn&apos;t be used as the sole basis for a hiring decision.
      </p>
    </article>
  );
}
