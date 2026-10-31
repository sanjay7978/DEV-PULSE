import Link from "next/link";
import { ArrowDown, ArrowRight, CircleAlert, CircleCheck, FileCheck2, ShieldCheck, Sparkles } from "lucide-react";
import Image from "next/image";
import { LandingSearch } from "@/components/landing-search";
import { WrappedButton } from "@/components/wrapped/wrapped-button";
import { LandingSky } from "@/components/report/constellation/landing-sky";
import { Report } from "@/components/report/report";
import { SiteFooter, SiteHeader } from "@/components/site-header";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { CountUp } from "@/components/ui/count-up";
import demoReport from "@/demo/demo-report.json";
import { getSessionUser } from "@/lib/auth";
import { buildConstellation } from "@/lib/constellation";
import { analysisResultSchema } from "@/lib/schemas";

// Validated at build time: a stale fixture fails the build instead of rendering a broken demo.
const demo = analysisResultSchema.parse(demoReport);

/** The sample developer's constellation, drawn in the hero card. */
const DEMO_SKY = buildConstellation(demo, { width: 600, height: 450 });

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

const DIFFERENCES = [
  { icon: FileCheck2, title: "Proof, not vibes", body: "Every skill and point links to the repo that proves it." },
  { icon: ShieldCheck, title: "AI that can't make things up", body: "Every AI sentence is checked against the code before you see it." },
  { icon: Sparkles, title: "Resume meets code", body: "Check a resume against GitHub and get stronger lines, built from facts." },
];

const AUTH_ERROR_MESSAGES: Record<string, string> = {
  auth_cancelled: "Sign-in was cancelled.",
  auth_state_mismatch: "Your sign-in session expired or was tampered with. Please try again.",
  auth_unverified_email: "Your Google account email must be verified to sign in.",
  auth_unavailable: "Sign-in is temporarily unavailable.",
  auth_failed: "Sign-in failed. Please try again.",
};

const STEPS = [
  {
    title: "Fetch",
    body: "Five GitHub GraphQL requests pull repos, dependency manifests, CI workflows, commit authorship, and a year of contributions.",
  },
  {
    title: "Score",
    body: "A deterministic engine weights original work over forks and tutorial clones, and records the evidence behind every point.",
  },
  {
    title: "Explain",
    body: "An LLM writes the briefing from those facts. Every strength must cite a repository, and claims about undetected skills are removed.",
  },
];

const GUARANTEES = [
  ["Every point has evidence", "Expand any category to see the repos and signals that produced it."],
  ["Skills come from code", "Dependencies, configs, and CI count. Keywords in a README don't."],
  ["Padding doesn't pay", "Forks and empty repos score zero; ten tutorial clones count as one project."],
  ["The AI can't invent skills", "Insights are checked against detected technologies before you see them."],
];

export default async function Home({ searchParams }: { searchParams: Promise<{ error?: string | string[] }> }) {
  const signedIn = Boolean(await getSessionUser());
  const { error } = await searchParams;
  const errorMessage = typeof error === "string" ? AUTH_ERROR_MESSAGES[error] : undefined;

  return (
    <>
      <SiteHeader signedIn={signedIn} />
      <main id="main">
        <section className="relative overflow-hidden border-b border-border">
          <div aria-hidden="true" className="bg-grid absolute inset-0 [mask-image:linear-gradient(to_bottom,black,transparent)]" />
          <div aria-hidden="true" className="hero-glow absolute inset-0" />
          <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-4 pb-16 pt-14 sm:px-6 sm:pb-20 sm:pt-20 lg:grid-cols-[1fr_24rem]">
            <div>
              {errorMessage && (
                <Alert className="mb-8 max-w-xl">
                  <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                  <p>{errorMessage}</p>
                </Alert>
              )}
              <p className="rise-in font-mono text-[11px] uppercase tracking-[0.2em] text-primary">GitHub profile → developer report</p>
              <h1 className="rise-in mt-4 max-w-4xl text-balance font-display text-5xl leading-[1.02] tracking-tight [animation-delay:80ms] sm:text-7xl">
                Read a GitHub profile <em className="text-primary">the way an engineer would.</em>
              </h1>
              <p className="rise-in mt-6 max-w-2xl text-pretty text-lg leading-8 text-muted-foreground [animation-delay:160ms]">
                DevPulse turns any public GitHub profile into a recruiter-ready report in seconds: a 0–100 score with the evidence behind every
                point, skills detected from real code, and AI insights that have to cite repositories.
              </p>
              <div className="rise-in mt-8 [animation-delay:240ms]">
                <LandingSearch signedIn={signedIn} />
              </div>
              <div className="rise-in mt-5 flex flex-wrap gap-3 [animation-delay:320ms]">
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
              </div>
              <div className="rise-in mt-4 [animation-delay:400ms]">
                <WrappedButton label="Watch a sample Wrapped" />
              </div>
            </div>

            {/* The proof card: a real sample developer, their score, and the code behind it. */}
            <a
              href="#sample"
              aria-label={`Sample report: ${demo.profile.name ?? demo.profile.username}, ${demo.score} out of 100`}
              className="rise-in group relative block rounded-2xl border border-border bg-card/90 p-6 shadow-2xl shadow-primary/10 backdrop-blur transition-transform duration-300 [animation-delay:200ms] hover:-translate-y-1"
            >
              <div className="flex items-center gap-3">
                <Image src={demo.profile.avatarUrl} alt="" width={44} height={44} className="size-11 rounded-lg border border-border" />
                <div className="min-w-0">
                  <p className="truncate font-medium">{demo.profile.name ?? demo.profile.username}</p>
                  <p className="font-mono text-xs text-muted-foreground">@{demo.profile.username}</p>
                </div>
                <span className="ml-auto rounded-full bg-primary-soft px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-primary">Sample</span>
              </div>
              <LandingSky constellation={DEMO_SKY} className="mt-4 aspect-[4/3] rounded-xl border border-night-border bg-night text-night-foreground shadow-[0_0_40px_-12px_var(--star-1)]" />
              <div className="mt-3 flex items-baseline gap-2" aria-hidden="true">
                <CountUp value={demo.score} className="font-display text-5xl leading-none tabular-nums" />
                <span className="font-mono text-[11px] uppercase tracking-wider text-subtle-foreground">/ 100 · {DEMO_SKY.stars.length} repos, one constellation</span>
              </div>
              <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.18em] text-subtle-foreground">Proven in code</p>
              <ul className="mt-2 space-y-2" aria-hidden="true">
                {PROOFS.map((proof, index) => (
                  <li key={proof.repo} className="rise-in flex items-center gap-2 rounded-lg border border-border bg-background/60 px-3 py-2 text-sm" style={{ animationDelay: `${600 + index * 180}ms` }}>
                    <CircleCheck className="size-4 shrink-0 text-primary" />
                    <span className="shrink-0">{proof.claim}</span>
                    <span className="ml-auto min-w-0 truncate font-mono text-[11px] text-subtle-foreground">{proof.repo}</span>
                  </li>
                ))}
              </ul>
            </a>
          </div>

          <div className="relative mx-auto max-w-6xl px-4 pb-14 sm:px-6">
            <ul className="grid gap-3 sm:grid-cols-3">
              {DIFFERENCES.map(({ icon: Icon, title, body }, index) => (
                <li key={title} className="rise-in flex gap-3 rounded-xl border border-border bg-card/70 p-4 backdrop-blur" style={{ animationDelay: `${400 + index * 100}ms` }}>
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary">
                    <Icon aria-hidden="true" className="size-4" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold">{title}</p>
                    <p className="mt-0.5 text-sm text-muted-foreground">{body}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section aria-labelledby="how-heading" className="border-b border-border">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
            <h2 id="how-heading" className="font-mono text-[11px] uppercase tracking-[0.2em] text-subtle-foreground">
              How it works
            </h2>
            <ol className="mt-6 grid gap-8 md:grid-cols-3">
              {STEPS.map((step, index) => (
                <li key={step.title}>
                  <p className="font-mono text-sm text-primary">0{index + 1}</p>
                  <h3 className="mt-2 font-display text-3xl">{step.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">{step.body}</p>
                </li>
              ))}
            </ol>
            <dl className="mt-14 grid gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-2 lg:grid-cols-4">
              {GUARANTEES.map(([title, body]) => (
                <div key={title} className="bg-card p-5">
                  <dt className="text-sm font-semibold">{title}</dt>
                  <dd className="mt-1 text-sm text-muted-foreground">{body}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section id="sample" aria-labelledby="sample-heading" className="scroll-mt-20">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
            <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 id="sample-heading" className="font-mono text-[11px] uppercase tracking-[0.2em] text-subtle-foreground">
                  Sample report
                </h2>
                <p className="mt-2 font-display text-3xl">The author&apos;s own profile, unedited.</p>
              </div>
              <p className="text-xs text-subtle-foreground">
                Generated <time dateTime={demo.meta.analyzedAt}>{new Date(demo.meta.analyzedAt).toLocaleDateString("en-US", { dateStyle: "medium" })}</time>{" "}
                · static snapshot ·{" "}
                <Link href="/trust" className="underline underline-offset-2 hover:text-foreground">
                  How the score works: try to fool it
                </Link>
              </p>
            </div>
            <Report result={demo} shareable={false} history={false} viewerSignedIn={signedIn} />
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
