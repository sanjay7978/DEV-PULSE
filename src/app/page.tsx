import Link from "next/link";
import { ArrowDown, ArrowRight, CircleAlert, CircleCheck, GitMerge, ShieldCheck } from "lucide-react";
import Image from "next/image";
import { Bento } from "@/components/landing/bento";
import { CommitTimeline, type TimelineStep } from "@/components/landing/commit-timeline";
import { ChatPreview, EvidencePreview, HeatPreview, JobFitPreview, ProjectPreview, QuestionPreview, SkyPreview, VennPreview } from "@/components/landing/feature-previews";
import { LandingSearch } from "@/components/landing-search";
import { WrappedButton } from "@/components/wrapped/wrapped-button";
import { ContributionGraph } from "@/components/report/contribution-graph";
import { Report } from "@/components/report/report";
import { AppShell } from "@/components/shell/app-shell";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { CountUp } from "@/components/ui/count-up";
import demoReport from "@/demo/demo-report.json";
import { TECH_RULES } from "@/engine/rules";
import { getSessionUser } from "@/lib/auth";
import { buildConstellation } from "@/lib/constellation";
import { FEATURES } from "@/lib/features";
import { matchOne } from "@/lib/job-match";
import { analysisResultSchema, type JobRequirement } from "@/lib/schemas";
import { wrappedStats } from "@/lib/wrapped";
import { ruleBasedQuestions } from "@/services/ai/interview";

// Validated at build time: a stale fixture fails the build instead of rendering a broken demo.
const demo = analysisResultSchema.parse(demoReport);

/** Up to 3 code-backed facts from the sample report for the hero's proof card. */
const PROOFS = demo.projects
  // Only repos that are mostly their own work: a proof card can't borrow someone else's code.
  .filter((project) => project.classification === "original" && project.technologies.length > 0 && (project.authoredShare ?? 0) >= 0.75)
  .sort((a, b) => Number(b.practices.tests) + Number(b.practices.ci) - (Number(a.practices.tests) + Number(a.practices.ci)) || (b.commits ?? 0) - (a.commits ?? 0))
  .slice(0, 3)
  .map((project) => ({
    claim: [project.technologies[0], project.practices.tests && "tests", project.practices.ci && "CI"].filter(Boolean).join(" · "),
    repo: project.name,
  }));


const AUTH_ERROR_MESSAGES: Record<string, string> = {
  auth_cancelled: "Sign-in was cancelled.",
  auth_state_mismatch: "Your sign-in session expired or was tampered with. Please try again.",
  auth_unverified_email: "Your Google account email must be verified to sign in.",
  auth_unavailable: "Sign-in is temporarily unavailable.",
  auth_failed: "Sign-in failed. Please try again.",
};

const STEPS: TimelineStep[] = [
  {
    hash: "fetch",
    title: "Fetch the evidence",
    body: "Five GitHub GraphQL requests pull repos, dependency manifests, CI workflows, commit authorship, and a year of contributions.",
    detail: "✓ manifests · workflows · authorship · calendar",
  },
  {
    hash: "score",
    title: "Score it deterministically",
    body: "The engine weights original work over forks and tutorial clones, and records the evidence behind every point. Same input, same score.",
    detail: "✓ 5 categories · evidence for every point",
  },
  {
    hash: "explain",
    title: "Explain it, checked",
    body: "An LLM writes the briefing from those facts. Every strength must cite a repository, and claims about undetected skills are removed.",
    detail: "✓ grounded · cited · rules fallback",
  },
];

/** Everything but the home page. */
const FEATURE_COUNT = FEATURES.filter((feature) => feature.id !== "home").length;

/** A short sample job, matched against the sample profile by the real rules. */
const SAMPLE_JOB: JobRequirement[] = [
  { name: "TypeScript", kind: "language", importance: "required" },
  { name: "React", kind: "technology", importance: "required" },
  { name: "PostgreSQL", kind: "technology", importance: "required" },
  { name: "Kubernetes", kind: "technology", importance: "preferred" },
];

const busiest = demo.projects.filter((project) => project.classification === "original" && project.technologies.length > 1).sort((a, b) => (b.commits ?? 0) - (a.commits ?? 0))[0];
const databaseRepos = demo.technologies.filter((technology) => technology.category === "database" && technology.strength === "strong").flatMap((technology) => technology.repos);

/** Feature-card previews, all from the sample report. */
const PREVIEWS = {
  constellation: <SkyPreview sky={buildConstellation(demo, { width: 640, height: 260 })} />,
  proofs: <EvidencePreview technologies={demo.technologies} />,
  xray: <ProjectPreview project={busiest} />,
  wrapped: <HeatPreview activity={demo.activity} streak={wrappedStats(demo).longestStreak?.length ?? null} />,
  "three-way": <VennPreview />,
  "mock-interview": <QuestionPreview question={ruleBasedQuestions(demo)[0]?.question} />,
  "job-fit": <JobFitPreview matches={SAMPLE_JOB.map((requirement) => matchOne(requirement, demo))} />,
  chat: <ChatPreview question="Which projects use a database?" sources={[...new Set(databaseRepos)].slice(0, 3)} />,
};

const GUARANTEES = [
  ["Every point has evidence", "Expand any category to see the repos and signals that produced it."],
  ["Skills come from code", "Dependencies, configs, and CI count. Keywords in a README don't."],
  ["Padding doesn't pay", "Forks and empty repos score zero; ten tutorial clones count as one project."],
  ["The AI can't invent skills", "Insights are checked against detected technologies before you see them."],
];

export default async function Home({ searchParams }: { searchParams: Promise<{ error?: string | string[] }> }) {
  const user = await getSessionUser();
  const signedIn = Boolean(user);
  const { error } = await searchParams;
  const errorMessage = typeof error === "string" ? AUTH_ERROR_MESSAGES[error] : undefined;

  return (
    <AppShell user={user} contained={false}>
      <section className="border-b border-border">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 pb-16 pt-10 sm:px-6 sm:pb-20 sm:pt-16 lg:grid-cols-[1fr_1.05fr]">
          <div>
            {errorMessage && (
              <Alert className="mb-8 max-w-xl">
                <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                <p>{errorMessage}</p>
              </Alert>
            )}
            <h1 className="rise-in max-w-3xl text-balance text-5xl font-semibold leading-[1.05] tracking-tight sm:text-6xl">
              Read a GitHub profile the way an <span className="underline decoration-primary decoration-4 underline-offset-[10px]">engineer</span> would.
            </h1>
            <p className="rise-in mt-6 max-w-xl text-pretty text-lg leading-8 text-muted-foreground [animation-delay:80ms]">
              DevPulse turns any public GitHub profile into a recruiter-ready report in seconds: a 0–100 score with the evidence behind every point,
              skills detected from real code, and AI insights that have to cite repositories.
            </p>
            <div className="rise-in mt-8 [animation-delay:160ms]">
              <LandingSearch signedIn={signedIn} />
            </div>
            <div className="rise-in mt-5 flex flex-wrap items-center gap-3 [animation-delay:240ms]">
              <Button asChild size="lg" variant={signedIn ? "default" : "outline"}>
                {signedIn ? (
                  <Link href="/dashboard">
                    Open dashboard <ArrowRight aria-hidden="true" className="size-4" />
                  </Link>
                ) : (
                  <a href="/api/auth/login">
                    Sign in with Google <ArrowRight aria-hidden="true" className="size-4" />
                  </a>
                )}
              </Button>
              <Button asChild size="lg" variant="ghost">
                <a href="#sample">
                  See a sample report <ArrowDown aria-hidden="true" className="size-4" />
                </a>
              </Button>
              <WrappedButton label="Watch a sample Wrapped" />
            </div>
            <p className="mt-8 text-sm text-muted-foreground">
              Detects {TECH_RULES.length} technologies from manifests, configs and workflows, never from README keywords.{" "}
              <Link href="/trust" className="text-accent hover:underline">
                How the score works
              </Link>
            </p>
          </div>

          {/* The sample developer as a GitHub-style profile card, with their real contribution calendar. */}
          <a
            href="#sample"
            aria-label={`Sample report: ${demo.profile.name ?? demo.profile.username}, ${demo.score} out of 100`}
            className="rise-in block min-w-0 overflow-hidden rounded-md border border-border bg-card shadow-sm transition-colors [animation-delay:120ms] hover:border-border-strong"
          >
            <div className="flex items-center gap-3 border-b border-border px-4 py-3">
              <Image src={demo.profile.avatarUrl} alt="" width={40} height={40} className="size-10 rounded-full border border-border" />
              <div className="min-w-0">
                <p className="truncate font-semibold">{demo.profile.name ?? demo.profile.username}</p>
                <p className="font-mono text-xs text-muted-foreground">{demo.profile.username}</p>
              </div>
              <div className="ml-auto text-right" aria-hidden="true">
                <p className="text-3xl font-semibold leading-none tabular-nums">
                  <CountUp value={demo.score} />
                  <span className="text-sm font-normal text-subtle-foreground"> / 100</span>
                </p>
                <p className="mt-1 text-[11px] text-muted-foreground">DevPulse score</p>
              </div>
            </div>
            <div className="border-b border-border px-4 py-4" aria-hidden="true">
              <ContributionGraph activity={demo.activity} fit compact />
            </div>
            <div className="px-4 py-3" aria-hidden="true">
              <p className="text-xs font-medium text-muted-foreground">Proven in code</p>
              <ul className="mt-2 space-y-1.5">
                {PROOFS.map((proof) => (
                  <li key={proof.repo} className="flex items-center gap-2 text-sm">
                    <CircleCheck className="size-4 shrink-0 text-primary" />
                    <span className="shrink-0">{proof.claim}</span>
                    <span className="ml-auto min-w-0 truncate font-mono text-xs text-accent">{proof.repo}</span>
                  </li>
                ))}
              </ul>
            </div>
          </a>
        </div>
      </section>

      {/* Every feature, in one place. */}
      <section id="features" aria-labelledby="features-heading" className="scroll-mt-20 border-b border-border">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
          <SectionIntro id="features-heading" title={`${FEATURE_COUNT} ways to read one profile`} body="Each card previews the sample developer's real data. Open one to try it on the sample report below." />
          <div className="mt-8">
            <Bento signedIn={signedIn} previews={PREVIEWS} />
          </div>
        </div>
      </section>

      {/* How it works, as a git log, and the guarantees as passing checks. */}
      <section aria-labelledby="how-heading" className="border-b border-border">
        <div className="mx-auto grid max-w-6xl gap-12 px-4 py-16 sm:px-6 sm:py-20 lg:grid-cols-[1.1fr_1fr]">
          <div>
            <SectionIntro id="how-heading" title="How it works" body="Three steps from username to report. Each one is deterministic or checked by code." />
            <div className="mt-8">
              <CommitTimeline steps={STEPS} />
            </div>
          </div>
          <div className="lg:pt-20">
            <div className="gh-box overflow-hidden">
              <div className="flex items-center gap-3 border-b border-border p-4">
                <span className="grid size-9 place-items-center rounded-full bg-primary text-primary-foreground">
                  <GitMerge aria-hidden="true" className="size-4" />
                </span>
                <div>
                  <p className="font-semibold">All checks have passed</p>
                  <p className="text-sm text-muted-foreground">{GUARANTEES.length} successful checks on every report</p>
                </div>
              </div>
              <dl className="divide-y divide-border">
                {GUARANTEES.map(([title, body]) => (
                  <div key={title} className="flex gap-3 px-4 py-3">
                    <CircleCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
                    <div>
                      <dt className="text-sm font-medium">{title}</dt>
                      <dd className="mt-0.5 text-sm text-muted-foreground">{body}</dd>
                    </div>
                  </div>
                ))}
              </dl>
              <div className="flex items-center justify-between gap-3 border-t border-border bg-muted/40 px-4 py-3 text-sm">
                <span className="inline-flex items-center gap-2 text-muted-foreground">
                  <ShieldCheck aria-hidden="true" className="size-4" />
                  Think you can fool it?
                </span>
                <Button asChild size="sm" variant="outline">
                  <Link href="/trust">Try the trust lab</Link>
                </Button>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="sample" aria-labelledby="sample-heading" className="scroll-mt-20">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <SectionIntro id="sample-heading" title="Sample report" body="The author's own profile, unedited." />
            <p className="text-xs text-subtle-foreground">
              Generated <time dateTime={demo.meta.analyzedAt}>{new Date(demo.meta.analyzedAt).toLocaleDateString("en-US", { dateStyle: "medium" })}</time> · static
              snapshot ·{" "}
              <Link href="/trust" className="underline underline-offset-2 hover:text-foreground">
                How the score works: try to fool it
              </Link>
            </p>
          </div>
          <Report result={demo} shareable={false} history={false} viewerSignedIn={signedIn} />
        </div>
      </section>

      <section className="px-4 pb-4 sm:px-6">
        <div className="mx-auto flex max-w-6xl flex-col items-start gap-6 rounded-md border border-border bg-card px-6 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-10">
          <div>
            <p className="text-2xl font-semibold tracking-tight">Your code already shows what you can do.</p>
            <p className="mt-1 text-muted-foreground">Get the report that proves it, with a link for every claim.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button asChild size="lg">
              {signedIn ? <Link href="/dashboard">Analyze a profile</Link> : <a href="/api/auth/login">Get started, it&apos;s free</a>}
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link href="/trust">How the score works</Link>
            </Button>
          </div>
        </div>
      </section>
    </AppShell>
  );
}

function SectionIntro({ id, title, body }: { id: string; title: string; body?: string }) {
  return (
    <div className="max-w-2xl">
      <h2 id={id} className="text-balance text-2xl font-semibold tracking-tight sm:text-3xl">
        {title}
      </h2>
      {body && <p className="mt-2 text-pretty text-muted-foreground">{body}</p>}
    </div>
  );
}
