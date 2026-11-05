import Link from "next/link";
import { ArrowDown, ArrowRight, CircleAlert, CircleCheck, GitMerge, ShieldCheck } from "lucide-react";
import Image from "next/image";
import { Bento } from "@/components/landing/bento";
import { CommitTimeline, type TimelineStep } from "@/components/landing/commit-timeline";
import { ContributionGrid } from "@/components/landing/contribution-grid";
import { TechMarquee } from "@/components/landing/tech-marquee";
import { LandingSearch } from "@/components/landing-search";
import { BorderBeam } from "@/components/motion/border-beam";
import { TiltCard } from "@/components/motion/tilt-card";
import { StaticDevCard, TIER_COLORS } from "@/components/card/dev-card";
import { Medallion } from "@/components/achievements/medallion";
import { WrappedButton } from "@/components/wrapped/wrapped-button";
import { LandingSky } from "@/components/report/constellation/landing-sky";
import { Report } from "@/components/report/report";
import { AppShell } from "@/components/shell/app-shell";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { CountUp } from "@/components/ui/count-up";
import demoReport from "@/demo/demo-report.json";
import { getSessionUser } from "@/lib/auth";
import { buildConstellation } from "@/lib/constellation";
import { devCard } from "@/lib/dev-card";
import { achievements, achievementSummary } from "@/lib/achievements";
import { readmeCardData, renderReadmeCard } from "@/lib/readme-cards";
import { FEATURES } from "@/lib/features";
import { analysisResultSchema } from "@/lib/schemas";
import { SCORING_VERSION } from "@/engine";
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

const STATS = [
  { value: TECH_RULES.length, label: "technologies detected from code" },
  { value: 5, label: "GitHub requests per profile" },
  { value: 0, label: "points from README keywords" },
  { value: FEATURE_COUNT, label: "features, one click away" },
];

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
      {/* Hero: a living contribution graph behind a terminal prompt. */}
      <section className="relative -mt-16 overflow-hidden border-b border-border pt-16">
        <ContributionGrid className="absolute inset-0 h-full w-full opacity-40 [mask-image:radial-gradient(ellipse_70%_60%_at_60%_40%,black_10%,transparent_75%)] dark:opacity-55" />
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_50%_at_25%_35%,var(--background)_0%,transparent_70%)]" />
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-background to-transparent" />

        <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-4 pb-14 pt-12 sm:px-6 sm:pb-20 sm:pt-20 lg:grid-cols-[1fr_25rem]">
          <div>
            {errorMessage && (
              <Alert className="mb-8 max-w-xl">
                <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                <p>{errorMessage}</p>
              </Alert>
            )}
            <Link
              href="/trust"
              className="rise-in group inline-flex items-center gap-2 rounded-full border border-border bg-card/90 py-1 pl-1 pr-3 font-mono text-xs text-muted-foreground transition-colors hover:border-primary hover:text-foreground"
            >
              <span className="rounded-full bg-primary-soft px-2 py-0.5 text-primary">v{SCORING_VERSION}</span>
              Scores come from code, not claims
              <ArrowRight aria-hidden="true" className="size-3 transition-transform group-hover:translate-x-0.5" />
            </Link>
            <h1 className="rise-in mt-6 max-w-4xl text-balance text-5xl font-semibold leading-[1.02] tracking-[-0.035em] [animation-delay:80ms] sm:text-7xl">
              Read a GitHub profile <span className="text-gradient-green">the way an engineer would.</span>
            </h1>
            <p className="rise-in mt-6 max-w-2xl text-pretty text-lg leading-8 text-muted-foreground [animation-delay:160ms]">
              DevPulse turns any public GitHub profile into a recruiter-ready report in seconds: a 0–100 score with the evidence behind every point,
              skills detected from real code, and AI insights that have to cite repositories.
            </p>
            <div className="rise-in mt-8 [animation-delay:240ms]">
              <LandingSearch signedIn={signedIn} />
            </div>
            <div className="rise-in mt-6 flex flex-wrap items-center gap-3 [animation-delay:320ms]">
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
          </div>

          {/* The proof card: a real sample developer, their score, and the code behind it. */}
          <TiltCard className="rise-in rounded-2xl [animation-delay:200ms]">
            <a
              href="#sample"
              aria-label={`Sample report: ${demo.profile.name ?? demo.profile.username}, ${demo.score} out of 100`}
              className="border-beam glass block rounded-2xl border border-border"
            >
              <BorderBeam />
              <div className="gh-box-header flex items-center gap-2.5 px-4 py-2.5">
                <Image src={demo.profile.avatarUrl} alt="" width={22} height={22} className="size-[22px] rounded-full border border-border" />
                <p className="min-w-0 truncate font-mono text-sm">
                  <span className="text-muted-foreground">{demo.profile.username}</span> <span className="text-subtle-foreground">/</span>{" "}
                  <span className="font-semibold">report</span>
                </p>
                <span className="ml-auto rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground">Sample</span>
              </div>
              <div className="p-4">
                <LandingSky constellation={DEMO_SKY} className="aspect-[4/3] rounded-xl border border-night-border bg-night text-night-foreground shadow-[0_0_40px_-12px_var(--star-1)]" />
                <div className="mt-4 flex items-baseline gap-2" aria-hidden="true">
                  <CountUp value={demo.score} className="text-5xl font-semibold leading-none tracking-tight tabular-nums" />
                  <span className="font-mono text-[11px] uppercase tracking-wider text-subtle-foreground">/ 100 · {DEMO_SKY.stars.length} repos, one constellation</span>
                </div>
                <p className="mt-3 font-mono text-[10px] uppercase tracking-[0.18em] text-subtle-foreground">Proven in code</p>
                <ul className="mt-2 space-y-1.5" aria-hidden="true">
                  {PROOFS.map((proof, index) => (
                    <li key={proof.repo} className="rise-in flex items-center gap-2 rounded-lg border border-border bg-background/50 px-3 py-2 text-sm" style={{ animationDelay: `${600 + index * 180}ms` }}>
                      <CircleCheck className="size-4 shrink-0 text-primary" />
                      <span className="shrink-0">{proof.claim}</span>
                      <span className="ml-auto min-w-0 truncate font-mono text-[11px] text-subtle-foreground">{proof.repo}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </a>
          </TiltCard>
        </div>

        <dl className="relative mx-auto grid max-w-6xl grid-cols-2 gap-px overflow-hidden px-4 pb-12 sm:px-6 lg:grid-cols-4">
          {STATS.map((stat, index) => (
            <div key={stat.label} className="rise-in border-l-2 border-border py-1 pl-4" style={{ animationDelay: `${450 + index * 90}ms` }}>
              <dd className="text-3xl font-semibold tracking-tight tabular-nums">
                <CountUp value={stat.value} />
              </dd>
              <dt className="mt-1 text-sm text-muted-foreground">{stat.label}</dt>
            </div>
          ))}
        </dl>
        <div className="relative pb-10">
          <TechMarquee />
        </div>
      </section>

      {/* Every feature, in one place. */}
      <section id="features" aria-labelledby="features-heading" className="scroll-mt-20 border-b border-border">
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
          <SectionIntro eyebrow="Everything in one place" id="features-heading" title={`One profile. ${FEATURE_COUNT} ways to read it.`} body="Every tool works on the same evidence. Try them on the sample report below, no sign-in needed for the public ones." />
          <div className="mt-10">
            <Bento
              signedIn={signedIn}
              extras={{
                card: (

                <span className="flex h-full items-center justify-center gap-6 px-2">
                  <StaticDevCard card={DEMO_CARD} sky={DEMO_CARD_SKY} id="bento-card" className="w-[160px] shrink-0 -rotate-6 transition-transform duration-500 group-hover:-rotate-2 group-hover:scale-[1.04]" />
                  <span className="min-w-0 text-left text-sm text-night-muted">
                    <span className="block text-lg font-semibold" style={{ color: TIER_COLORS[DEMO_CARD.rarity.tier] }}>
                      {DEMO_CARD.rarity.label}
                    </span>
                    <span className="block text-night-foreground">
                      {DEMO_CARD.score}/100 · {DEMO_CARD.role}
                    </span>
                    <span className="mt-1 block">{DEMO_CARD.archetype}</span>
                    <span className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-night-border px-3 py-1 text-xs text-night-foreground">Open the pack →</span>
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
                      <span className="font-semibold text-night-foreground">{DEMO_BADGE_SUMMARY.level}</span> · {DEMO_BADGE_SUMMARY.points} / {DEMO_BADGE_SUMMARY.maxPoints} points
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
            <SectionIntro eyebrow="How it works" id="how-heading" title="Three commits from username to report." body="No black box: every stage is deterministic or checked by code." />
            <div className="mt-10">
              <CommitTimeline steps={STEPS} />
            </div>
          </div>
          <div className="lg:pt-24">
            <div className="gh-box overflow-hidden shadow-[var(--shadow-glow)]">
              <div className="flex items-center gap-3 border-b border-border p-4">
                <span className="grid size-10 place-items-center rounded-full bg-primary text-primary-foreground shadow-[0_0_24px_-4px_var(--primary)]">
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
            <SectionIntro eyebrow="Sample report" id="sample-heading" title="The author's own profile, unedited." />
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

      {/* Final call to action. */}
      <section className="px-4 pb-8 sm:px-6">
        <div className="border-beam relative mx-auto max-w-6xl overflow-hidden rounded-3xl border border-border bg-[var(--night)] px-6 py-16 text-center text-[var(--night-foreground)] sm:px-12">
          <BorderBeam />
          <ContributionGrid className="absolute inset-0 h-full w-full opacity-30 [mask-image:radial-gradient(ellipse_at_center,black,transparent_70%)]" />
          <div className="relative">
            <p className="font-mono text-xs uppercase tracking-[0.2em] text-[var(--star-1)]">$ devpulse analyze you</p>
            <p className="mx-auto mt-4 max-w-2xl text-balance text-4xl font-semibold tracking-tight sm:text-5xl">Your code already proves what you can do.</p>
            <p className="mx-auto mt-4 max-w-xl text-[var(--night-muted)]">Get the report that shows it, with a link for every claim.</p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Button asChild size="lg">
                {signedIn ? <Link href="/dashboard">Analyze a profile</Link> : <a href="/api/auth/login">Get started, it&apos;s free</a>}
              </Button>
              <Button asChild size="lg" variant="outline" className="border-[var(--night-border)] bg-transparent text-[var(--night-foreground)] hover:bg-white/5">
                <Link href="/trust">How the score works</Link>
              </Button>
            </div>
          </div>
        </div>
      </section>
    </AppShell>
  );
}

function SectionIntro({ eyebrow, id, title, body }: { eyebrow: string; id: string; title: string; body?: string }) {
  return (
    <div className="max-w-2xl">
      <p className="font-mono text-xs uppercase tracking-[0.2em] text-primary">{eyebrow}</p>
      <h2 id={id} className="mt-3 text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
        {title}
      </h2>
      {body && <p className="mt-3 text-pretty text-muted-foreground">{body}</p>}
    </div>
  );
}
