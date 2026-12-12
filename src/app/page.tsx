import Link from "next/link";
import { ArrowDown, ArrowRight, CircleAlert, CircleCheck, GitMerge, ShieldCheck } from "lucide-react";
import Image from "next/image";
import { CommitTimeline, type TimelineStep } from "@/components/landing/commit-timeline";
import { FeatureShowcase } from "@/components/landing/feature-showcase";
import { DemoVideo } from "@/components/landing/demo-video";
import { LandingSearch } from "@/components/landing-search";
import { StaticDevCard, TIER_COLORS } from "@/components/card/dev-card";
import { Medallion } from "@/components/achievements/medallion";
import { LandingSky } from "@/components/report/constellation/landing-sky";
import { Report } from "@/components/report/report";
import { AppShell } from "@/components/shell/app-shell";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { CountUp } from "@/components/ui/count-up";
import demoReport from "@/demo/demo-report";
import { authDestinationLabel, authLoginHref, authReturnPath } from "@/lib/auth-return";
import { getSessionUser } from "@/lib/auth";
import { buildConstellation } from "@/lib/constellation";
import { devCard } from "@/lib/dev-card";
import { achievements, achievementSummary } from "@/lib/achievements";
import { readmeCardData, renderReadmeCard } from "@/lib/readme-cards";
import { analysisResultSchema } from "@/lib/schemas";
import { TECH_RULES } from "@/engine/rules";

// Validated at build time: a stale fixture fails the build instead of rendering a broken demo.
const demo = analysisResultSchema.parse(demoReport);

/** The sample developer's constellation, drawn in the hero card. */
const DEMO_SKY = buildConstellation(demo, { width: 600, height: 450 });

/** The sample developer's trading card, for the feature grid. */
const DEMO_CARD = devCard(demo);
const DEMO_CARD_SKY = buildConstellation(demo, { width: 640, height: 360 });

/** The sample's best badges first, for the feature grid. */
const DEMO_BADGES = [...achievements(demo)].sort((a, b) => b.tier - a.tier || b.progress - a.progress);
const DEMO_BADGE_SUMMARY = achievementSummary(DEMO_BADGES);
/** The sample's Stats README card (generated and escaped by our own renderer), sized to the tile. */
const DEMO_README_CARD = renderReadmeCard("stats", readmeCardData(demo), "dark").replace(/width="495" height="195"/, 'style="width:100%;max-width:440px;height:auto"');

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
  auth_unavailable: "Sign-in is temporarily unavailable: we couldn't reach our database. Please try again in a minute.",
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
    detail: "✓ 6 categories · evidence for every point",
  },
  {
    hash: "explain",
    title: "Explain it, checked",
    body: "An LLM writes the briefing from those facts. Every strength must cite a repository, and claims about undetected skills are removed.",
    detail: "✓ grounded · cited · rules fallback",
  },
];

const STATS = [
  { value: TECH_RULES.length, label: "technologies detected from code" },
  { value: 7, label: "GitHub requests per profile" },
  { value: 0, label: "points from README keywords" },
];

const GUARANTEES = [
  ["Every point has evidence", "Expand any category to see the repos and signals that produced it."],
  ["Skills come from code", "Dependencies, configs, and CI count. Keywords in a README don't."],
  ["Padding doesn't pay", "Forks and empty repos score zero; ten tutorial clones count as one project."],
  ["The AI can't invent skills", "Insights are checked against detected technologies before you see them."],
];

export default async function Home({ searchParams }: { searchParams: Promise<{ error?: string | string[]; signIn?: string | string[] }> }) {
  const user = await getSessionUser();
  const signedIn = Boolean(user);
  const { error, signIn } = await searchParams;
  const returnPath = authReturnPath(typeof signIn === "string" ? signIn : undefined);
  const destination = returnPath ? authDestinationLabel(returnPath) : undefined;
  const errorMessage = typeof error === "string" ? AUTH_ERROR_MESSAGES[error] : undefined;

  return (
    <AppShell user={user} contained={false}>
      {/* Hero: the promise on the left, the one live moment on the right: a real profile's constellation. */}
      <section className="relative -mt-16 overflow-hidden border-b border-border pt-16">
        <div aria-hidden="true" className="pointer-events-none absolute right-[-10%] top-0 h-[36rem] w-[46rem] bg-[radial-gradient(closest-side,color-mix(in_oklab,var(--star-1)_10%,transparent),transparent)]" />
        <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-4 pb-16 pt-12 sm:px-6 sm:pb-20 sm:pt-20 lg:grid-cols-[1fr_26rem] lg:gap-16">
          <div>
            {!signedIn && returnPath && destination && (
              <Alert className="mb-6 max-w-xl" role="status" variant="info">
                <p>Sign in to open {destination}.</p>
                <Link href={authLoginHref(returnPath)} className="font-medium text-primary underline">Continue with Google</Link>
              </Alert>
            )}
            {errorMessage && (
              <Alert className="mb-8 max-w-xl">
                <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                <p>{errorMessage}</p>
              </Alert>
            )}
            <h1 className="rise-in max-w-3xl text-balance text-5xl font-semibold leading-[1.04] tracking-[-0.035em] sm:text-6xl lg:text-[4.25rem]">
              Read a GitHub profile the way an engineer would.
            </h1>
            <p className="rise-in mt-6 max-w-xl text-pretty text-lg leading-8 text-muted-foreground [animation-delay:80ms]">
              A 0–100 score with the evidence behind every point, skills detected from real code, and AI insights that have to cite a repository.
            </p>
            <div className="rise-in mt-8 [animation-delay:160ms]">
              <LandingSearch signedIn={signedIn} />
            </div>
            <div className="rise-in mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm [animation-delay:220ms]">
              <a href="#sample" className="inline-flex items-center gap-1.5 font-medium text-foreground hover:text-primary">
                See a sample report <ArrowDown aria-hidden="true" className="size-4" />
              </a>
              <Link href="/trust#viva-preview" className="font-medium text-muted-foreground hover:text-primary">Preview a code viva</Link>
              {signedIn ? (
                <Link href="/dashboard" className="text-muted-foreground hover:text-foreground">
                  Open your dashboard
                </Link>
              ) : (
                <span className="text-muted-foreground">
                  1 free analysis a day, no sign-in.{" "}
                  <a href="/api/auth/login" className="text-foreground hover:text-primary">
                    Sign in for more
                  </a>
                </span>
              )}
            </div>
            <dl className="rise-in mt-12 grid max-w-xl grid-cols-3 gap-6 border-t border-border pt-6 [animation-delay:280ms]">
              {STATS.map((stat) => (
                <div key={stat.label}>
                  <dd className="text-2xl font-semibold tracking-tight tabular-nums">{stat.value}</dd>
                  <dt className="mt-0.5 text-sm text-muted-foreground">{stat.label}</dt>
                </div>
              ))}
            </dl>
          </div>

          {/* The proof card: a real sample developer, their score, and the code behind it. */}
          <a
            href="#sample"
            aria-label={`Sample report: ${demo.profile.name ?? demo.profile.username}, ${demo.score} out of 100`}
            className="rise-in block rounded-xl border border-border bg-card shadow-float transition-colors [animation-delay:120ms] hover:border-border-strong"
          >
            <div className="flex items-center gap-2.5 border-b border-border px-4 py-2.5">
              <Image src={demo.profile.avatarUrl} alt="" width={22} height={22} className="size-[22px] rounded-full border border-border" />
              <p className="min-w-0 truncate font-mono text-sm">
                <span className="text-muted-foreground">{demo.profile.username}</span> <span className="text-subtle-foreground">/</span>{" "}
                <span className="font-semibold">report</span>
              </p>
              <span className="ml-auto rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground">Sample</span>
            </div>
            <div className="p-4">
              <LandingSky constellation={DEMO_SKY} className="aspect-[4/3] rounded-lg border border-night-border bg-night text-night-foreground" />
              <div className="mt-4 flex items-baseline gap-2" aria-hidden="true">
                <CountUp value={demo.score} className="text-5xl font-semibold leading-none tracking-tight tabular-nums" />
                <span className="text-sm text-muted-foreground">/ 100, from {DEMO_SKY.stars.length} repos</span>
              </div>
              <ul className="mt-4 space-y-1.5" aria-hidden="true">
                {PROOFS.map((proof, index) => (
                  <li key={proof.repo} className="rise-in flex items-center gap-2 rounded-md bg-muted/60 px-3 py-2 text-sm" style={{ animationDelay: `${500 + index * 140}ms` }}>
                    <CircleCheck className="size-4 shrink-0 text-primary" />
                    <span className="shrink-0">{proof.claim}</span>
                    <span className="ml-auto min-w-0 truncate font-mono text-xs text-subtle-foreground">{proof.repo}</span>
                  </li>
                ))}
              </ul>
            </div>
          </a>
        </div>
      </section>

      {/* The one-minute tour. */}
      <section id="demo" aria-labelledby="demo-heading" className="scroll-mt-20 border-b border-border">
        <div className="mx-auto max-w-5xl px-4 py-20 sm:px-6">
          <SectionIntro id="demo-heading" title="See it in 60 seconds." body="From a username to the score, the code behind a skill, Year in code, the developer card and a battle. Recorded from the real app." />
          <div className="mt-10">
            <DemoVideo />
          </div>
        </div>
      </section>

      {/* Every feature, grouped by what you want to do. */}
      <section id="features" aria-labelledby="features-heading" className="scroll-mt-20 border-b border-border">
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
          <SectionIntro id="features-heading" title="One profile, every way to read it." body="Every tool works on the same evidence. Try them on the sample report below; the public ones need no sign-in." />
          <div className="mt-10">
            <FeatureShowcase
              signedIn={signedIn}
              extras={{
                card: (
                  <span className="flex h-full items-center justify-center gap-6 px-2">
                    <StaticDevCard card={DEMO_CARD} sky={DEMO_CARD_SKY} id="bento-card" className="w-[170px] shrink-0 -rotate-6" />
                    <span className="min-w-0 text-left text-sm text-night-muted">
                      <span className="block text-lg font-semibold" style={{ color: TIER_COLORS[DEMO_CARD.rarity.tier] }}>
                        {DEMO_CARD.rarity.label}
                      </span>
                      <span className="block text-night-foreground">
                        {DEMO_CARD.score}/100, {DEMO_CARD.role}
                      </span>
                      <span className="mt-1 block">{DEMO_CARD.archetype}</span>
                    </span>
                  </span>
                ),
                readme: <span className="flex h-full items-center justify-center" dangerouslySetInnerHTML={{ __html: DEMO_README_CARD }} />,
                achievements: (
                  <span className="flex h-full flex-col items-center justify-center gap-4 px-2">
                    <span className="flex flex-wrap items-center justify-center gap-2">
                      {DEMO_BADGES.slice(0, 6).map((badge) => (
                        <Medallion key={badge.id} icon={badge.icon} tier={badge.tier} size={56} />
                      ))}
                    </span>
                    <span className="text-sm text-night-muted">
                      <span className="font-semibold text-night-foreground">{DEMO_BADGE_SUMMARY.level}</span>, {DEMO_BADGE_SUMMARY.points} of {DEMO_BADGE_SUMMARY.maxPoints} points
                    </span>
                  </span>
                ),
              }}
            />
          </div>
        </div>
      </section>

      {/* How it works, as a git log, and the guarantees as passing checks. */}
      <section aria-labelledby="how-heading" className="border-b border-border">
        <div className="mx-auto grid max-w-6xl gap-12 px-4 py-20 sm:px-6 lg:grid-cols-[1.1fr_1fr]">
          <div>
            <SectionIntro id="how-heading" title="Three commits from username to report." body="No black box: every stage is deterministic or checked by code." />
            <div className="mt-10">
              <CommitTimeline steps={STEPS} />
            </div>
          </div>
          <div className="lg:pt-24">
            <div className="gh-box overflow-hidden shadow-card">
              <div className="flex items-center gap-3 border-b border-border p-4">
                <span className="grid size-10 place-items-center rounded-full bg-primary text-primary-foreground">
                  <GitMerge aria-hidden="true" className="size-5" />
                </span>
                <div>
                  <p className="font-semibold">All checks have passed</p>
                  <p className="text-sm text-muted-foreground">{GUARANTEES.length} successful checks on every report</p>
                </div>
              </div>
              <dl className="divide-y divide-border">
                {GUARANTEES.map(([title, body]) => (
                  <div key={title} className="flex gap-3 px-4 py-3.5">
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
                  <ShieldCheck aria-hidden="true" className="size-4 text-primary" />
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
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <SectionIntro id="sample-heading" title="A sample report: the author's own profile, unedited." />
            <p className="text-xs text-subtle-foreground">
              Generated <time dateTime={demo.meta.analyzedAt}>{new Date(demo.meta.analyzedAt).toLocaleDateString("en-US", { dateStyle: "medium" })}</time> · static
              snapshot
            </p>
          </div>
          <Report result={demo} shareable={false} history={false} viewerSignedIn={signedIn} />
        </div>
      </section>

      {/* Final call to action. */}
      <section className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-col items-start gap-6 px-4 py-20 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="max-w-xl text-balance text-3xl font-semibold tracking-tight sm:text-4xl">Your code already proves what you can do.</h2>
            <p className="mt-3 max-w-xl text-muted-foreground">Get the report that shows it, with a link for every claim.</p>
          </div>
          <Button asChild size="lg">
            {signedIn ? (
              <Link href="/dashboard">
                Analyze a profile <ArrowRight aria-hidden="true" className="size-4" />
              </Link>
            ) : (
              <a href="/api/auth/login">
                Sign in with Google <ArrowRight aria-hidden="true" className="size-4" />
              </a>
            )}
          </Button>
        </div>
      </section>
    </AppShell>
  );
}

function SectionIntro({ id, title, body }: { id: string; title: string; body?: string }) {
  return (
    <div className="max-w-2xl">
      <h2 id={id} className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
        {title}
      </h2>
      {body && <p className="mt-3 text-pretty text-muted-foreground">{body}</p>}
    </div>
  );
}
