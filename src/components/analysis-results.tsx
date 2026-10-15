import Image from "next/image";
import dynamic from "next/dynamic";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  BriefcaseBusiness,
  Check,
  Clock,
  Code2,
  ExternalLink,
  GitFork,
  Github,
  Layers3,
  Star,
} from "lucide-react";
import type { AnalysisResult } from "@/types";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ScoreBreakdown } from "@/components/score-breakdown";

const SkillVisualization = dynamic(
  () => import("@/components/skill-visualization").then((module) => module.SkillVisualization),
  {
    ssr: false,
    loading: () => <Card className="h-full min-h-96 animate-pulse bg-card" aria-label="Loading skill visualization" />,
  },
);

const CATEGORY_LABELS: Record<keyof AnalysisResult["techByCategory"], string> = {
  frontend: "Frontend",
  backend: "Backend",
  database: "Database",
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

function SectionHeading({ eyebrow, title, description }: { eyebrow: string; title: string; description: string }) {
  return (
    <div className="mb-5 sm:mb-6">
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">{eyebrow}</p>
      <h2 className="mt-2 text-xl font-semibold tracking-tight text-white sm:text-2xl">{title}</h2>
      <p className="mt-1.5 text-sm leading-6 text-muted-foreground">{description}</p>
    </div>
  );
}

function RepoLink({ owner, repo }: { owner: string; repo: string }) {
  return (
    <a
      href={`https://github.com/${owner}/${repo}`}
      target="_blank"
      rel="noreferrer"
      className="rounded font-mono text-xs text-slate-400 underline decoration-slate-700 underline-offset-2 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {repo}
    </a>
  );
}

export function AnalysisResults({ result }: { result: AnalysisResult }) {
  const { profile, repoStats } = result;
  const strongTechnologies = result.technologies.filter((technology) => technology.strength === "strong");
  const languages = strongTechnologies.filter((technology) => technology.category === "language");
  const mentionedOnly = result.technologies.filter((technology) => technology.strength === "weak");
  const activity = result.scoring.categories.find((category) => category.id === "activity");
  const categoryEntries = Object.entries(result.techByCategory) as Array<[keyof AnalysisResult["techByCategory"], string[]]>;

  const metrics = [
    { label: "Public repositories", value: profile.publicRepos.toLocaleString(), detail: `${repoStats.total} analyzed`, icon: BookOpen },
    {
      label: "Original repositories",
      value: repoStats.original.toLocaleString(),
      detail: `${repoStats.forks} forks, ${repoStats.tutorial} tutorial, ${repoStats.empty} empty`,
      icon: GitFork,
    },
    { label: "Code-backed technologies", value: strongTechnologies.length.toLocaleString(), detail: `${mentionedOnly.length} more mentioned only`, icon: Code2 },
    { label: "Activity", value: activity ? `${activity.score}/${activity.max}` : "—", detail: "Consistency over the last year", icon: Activity },
  ];

  return (
    <section aria-label={`Analysis for ${profile.username}`} className="col-span-full mt-10 space-y-12 border-t border-border pt-10 sm:mt-12 sm:space-y-14 sm:pt-12">
      {!result.aiInsightsAvailable && (
        <div role="status" className="flex gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-amber-100">
          <AlertTriangle aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-amber-400" />
          <div>
            <p className="font-medium">AI insights are unavailable for this analysis.</p>
            <p className="mt-1 text-sm text-amber-200/70">The score and technology breakdown are complete. The written insights below were generated from scoring rules, without an AI model.</p>
          </div>
        </div>
      )}

      <Card className="overflow-hidden border-slate-700/80 shadow-xl shadow-black/10">
        <div className="grid lg:grid-cols-[1fr_25rem]">
          <div className="p-5 sm:p-7 lg:p-8">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
              <Image src={profile.avatarUrl} alt={`${profile.username}'s avatar`} width={96} height={96} className="size-20 rounded-xl border border-slate-700 bg-muted object-cover sm:size-24" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="truncate text-2xl font-semibold tracking-tight text-white sm:text-3xl">{profile.name ?? profile.username}</h2>
                  <Badge className="border border-blue-500/25 bg-blue-500/10 text-blue-300">{result.experienceLevel}</Badge>
                </div>
                <a href={profile.url} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-slate-400 transition-colors hover:text-primary">
                  <Github aria-hidden="true" className="size-4" />@{profile.username}<ExternalLink aria-hidden="true" className="size-3.5" />
                </a>
                {profile.bio && <p className="mt-4 max-w-2xl text-sm leading-6 text-slate-300 sm:text-base">{profile.bio}</p>}
                <p className="mt-4 max-w-2xl text-sm leading-6 text-slate-300">{result.summary}</p>
                <div className="mt-5 flex flex-wrap gap-2">
                  {languages.slice(0, 6).map((technology) => (
                    <Badge key={technology.name} className="border border-border bg-secondary text-slate-300">
                      {technology.name} <span className="ml-1 text-slate-500">{result.languageShare[technology.name]}%</span>
                    </Badge>
                  ))}
                </div>
              </div>
            </div>
            <dl className="mt-7 grid grid-cols-3 gap-3 border-t border-border pt-5 sm:max-w-lg">
              <div><dt className="text-xs text-muted-foreground">Followers</dt><dd className="mt-1 text-lg font-semibold tabular-nums text-white">{profile.followers.toLocaleString()}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Following</dt><dd className="mt-1 text-lg font-semibold tabular-nums text-white">{profile.following.toLocaleString()}</dd></div>
              <div>
                <dt className="text-xs text-muted-foreground">Analyzed</dt>
                <dd className="mt-1 flex items-center gap-1 text-sm font-medium text-slate-300">
                  <Clock aria-hidden="true" className="size-3.5" />
                  <time dateTime={result.meta.analyzedAt}>{new Date(result.meta.analyzedAt).toLocaleDateString()}</time>
                  {result.meta.cached && <span className="text-xs text-slate-500">(cached)</span>}
                </dd>
              </div>
            </dl>
          </div>

          <div className="border-t border-border bg-slate-950/35 p-5 sm:p-7 lg:border-l lg:border-t-0 lg:p-8">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Intelligence score</p>
                <p className="mt-2 text-sm text-slate-400">Deterministic, evidence-based</p>
              </div>
              <div className="text-right"><strong className="text-5xl font-semibold tracking-tight text-white">{result.score}</strong><span className="ml-1 text-sm text-slate-500">/100</span></div>
            </div>
            <ScoreBreakdown categories={result.scoring.categories} />
            <p className="mt-5 text-[11px] text-slate-600">Scoring v{result.scoring.version}</p>
          </div>
        </div>
      </Card>

      <section>
        <SectionHeading eyebrow="Profile signals" title="Developer metrics" description="Forks, empty repositories, and tutorial clones are counted separately and contribute little or nothing to the score." />
        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {metrics.map(({ label, value, detail, icon: Icon }) => (
            <Card key={label} className="p-5">
              <div className="flex items-start justify-between"><dt className="text-sm font-medium text-slate-400">{label}</dt><Icon aria-hidden="true" className="size-4 text-slate-500" /></div>
              <dd className="mt-5 text-3xl font-semibold tracking-tight tabular-nums text-white">{value}</dd>
              <p className="mt-1.5 text-xs text-slate-500">{detail}</p>
            </Card>
          ))}
        </dl>
      </section>

      <section>
        <SectionHeading eyebrow="Hiring analysis" title="Recruiter intelligence" description="Every strength cites the repositories that support it." />
        <div className="grid items-stretch gap-4 lg:grid-cols-2">
          <Card className="h-full">
            <CardHeader className="border-b border-border"><CardTitle>Recruiter insights</CardTitle><CardDescription>A concise briefing for profile review and candidate screening.</CardDescription></CardHeader>
            <CardContent className="space-y-6 pt-5 sm:pt-6">
              <div>
                <h3 className="mb-3 text-xs font-semibold uppercase tracking-[0.14em] text-emerald-400">Demonstrated strengths</h3>
                {result.insights.strengths.length > 0 ? (
                  <ul className="space-y-3">
                    {result.insights.strengths.map((strength) => (
                      <li key={strength.text} className="flex items-start gap-3 text-sm leading-6 text-slate-300">
                        <Check aria-hidden="true" className="mt-1 size-4 shrink-0 text-emerald-400" />
                        <div>
                          <p>{strength.text}</p>
                          <p className="mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5">
                            <span className="sr-only">Evidence:</span>
                            {strength.repos.map((repo) => <RepoLink key={repo} owner={profile.username} repo={repo} />)}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">No strengths with enough public evidence.</p>
                )}
              </div>
              {result.insights.limitedEvidence.length > 0 && <div className="border-t border-border pt-5"><h3 className="mb-3 text-xs font-semibold uppercase tracking-[0.14em] text-amber-400">Limited public evidence</h3><ul className="space-y-3">{result.insights.limitedEvidence.map((area) => <li key={area} className="flex items-start gap-3 text-sm leading-6 text-slate-400"><AlertTriangle aria-hidden="true" className="mt-1 size-4 shrink-0 text-amber-400" /><span>{area}</span></li>)}</ul></div>}
              {result.insights.projectInsights && <div className="border-t border-border pt-5"><h3 className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">Project assessment</h3><p className="whitespace-pre-line text-sm leading-6 text-slate-300">{result.insights.projectInsights}</p></div>}
              {result.insights.profileAssessment && <div className="rounded-lg border border-blue-500/20 bg-blue-500/[0.06] p-4"><p className="text-xs font-semibold uppercase tracking-[0.14em] text-blue-300">Profile assessment</p><p className="mt-2 text-sm font-medium leading-6 text-white">{result.insights.profileAssessment}</p></div>}
              {result.insights.recommendedRoles.length > 0 && <div><h3 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-slate-500"><BriefcaseBusiness aria-hidden="true" className="size-4" />Suggested roles</h3><div className="flex flex-wrap gap-2">{result.insights.recommendedRoles.map((role) => <Badge key={role} className="border border-border bg-secondary text-slate-300">{role}</Badge>)}</div></div>}
            </CardContent>
          </Card>
          <SkillVisualization coverage={result.skillCoverage} />
        </div>
      </section>

      <section>
        <SectionHeading eyebrow="Project evidence" title="Top repositories" description="Ranked by how much evidence each repository contributes, not by recency." />
        <Card className="overflow-hidden">
          {result.repositories.length > 0 ? (
            <div className="divide-y divide-border">
              {result.repositories.map((repository) => {
                const discount = CLASSIFICATION_LABELS[repository.classification];
                return (
                  <a key={repository.url} href={repository.url} target="_blank" rel="noreferrer" className="group grid gap-4 p-5 transition-colors hover:bg-slate-800/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:grid-cols-[1fr_auto] sm:items-center sm:p-6">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate font-semibold text-white transition-colors group-hover:text-primary">{repository.name}</h3>
                        <ArrowUpRight aria-hidden="true" className="size-4 shrink-0 text-slate-600 transition group-hover:text-primary" />
                        {discount && <Badge className="border border-amber-500/25 bg-amber-500/10 text-amber-300" title={repository.reasons.join("; ")}>{discount} · {Math.round(repository.weight * 100)}%</Badge>}
                      </div>
                      <p className="mt-1.5 line-clamp-2 max-w-3xl text-sm leading-6 text-slate-400">{repository.description ?? "No description provided."}</p>
                      {repository.technologies.length > 0 && <p className="mt-2 flex flex-wrap gap-1.5">{repository.technologies.map((technology) => <span key={technology} className="rounded bg-secondary px-1.5 py-0.5 text-[11px] text-slate-400">{technology}</span>)}</p>}
                    </div>
                    <div className="flex items-center gap-4 text-xs text-slate-400 sm:justify-end">
                      {repository.language && <span className="flex items-center gap-2"><span className="size-2 rounded-full bg-blue-400" />{repository.language}</span>}
                      <span className="flex items-center gap-1.5"><Star aria-hidden="true" className="size-3.5" /><span className="sr-only">Stars:</span>{repository.stars.toLocaleString()}</span>
                      <span className="flex items-center gap-1.5"><GitFork aria-hidden="true" className="size-3.5" /><span className="sr-only">Forks:</span>{repository.forks.toLocaleString()}</span>
                    </div>
                  </a>
                );
              })}
            </div>
          ) : (
            <p className="p-6 text-sm text-muted-foreground">No original public repositories found.</p>
          )}
        </Card>
      </section>

      <section className="pb-6">
        <SectionHeading eyebrow="Technical footprint" title="Technology stack" description="Detected from dependencies, config files, CI workflows, and language statistics." />
        <Card>
          <CardContent className="grid gap-7 pt-5 sm:grid-cols-2 sm:pt-6 lg:grid-cols-3">
            {categoryEntries.map(([category, technologies]) => technologies.length > 0 && (
              <div key={category}>
                <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white"><Layers3 aria-hidden="true" className="size-4 text-primary" />{CATEGORY_LABELS[category]}</h3>
                <div className="flex flex-wrap gap-2">{technologies.map((technology) => <Badge key={technology} className="border border-border bg-secondary text-slate-300">{technology}</Badge>)}</div>
              </div>
            ))}
            {languages.length > 0 && (
              <div>
                <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white"><Code2 aria-hidden="true" className="size-4 text-primary" />Languages</h3>
                <div className="flex flex-wrap gap-2">{languages.map((technology) => <Badge key={technology.name} className="border border-border bg-secondary text-slate-300">{technology.name}</Badge>)}</div>
              </div>
            )}
          </CardContent>
          {mentionedOnly.length > 0 && (
            <div className="border-t border-border px-5 py-4 text-xs text-slate-500 sm:px-6">
              <span className="font-medium text-slate-400">Mentioned in READMEs or topics only (not scored):</span> {mentionedOnly.map((technology) => technology.name).join(", ")}
            </div>
          )}
        </Card>
      </section>
    </section>
  );
}
