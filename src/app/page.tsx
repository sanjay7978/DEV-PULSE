import Link from "next/link";
import { ArrowDown, ArrowRight, CircleAlert } from "lucide-react";
import { Report } from "@/components/report/report";
import { SiteFooter, SiteHeader } from "@/components/site-header";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import demoReport from "@/demo/demo-report.json";
import { getSessionUser } from "@/lib/auth";
import { analysisResultSchema } from "@/lib/schemas";

// Validated at build time: a stale fixture fails the build instead of rendering a broken demo.
const demo = analysisResultSchema.parse(demoReport);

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
        <section className="bg-grid border-b border-border">
          <div className="mx-auto max-w-6xl px-4 pb-16 pt-14 sm:px-6 sm:pb-24 sm:pt-20">
            {errorMessage && (
              <Alert className="mb-8 max-w-xl">
                <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                <p>{errorMessage}</p>
              </Alert>
            )}
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-primary">GitHub profile → developer report</p>
            <h1 className="mt-4 max-w-4xl text-balance font-display text-5xl leading-[1.02] tracking-tight sm:text-7xl">
              Read a GitHub profile <em className="text-primary">the way an engineer would.</em>
            </h1>
            <p className="mt-6 max-w-2xl text-pretty text-lg leading-8 text-muted-foreground">
              DevPulse turns any public GitHub profile into a recruiter-ready report in seconds: a 0–100 score with the evidence behind every
              point, skills detected from real code, and AI insights that have to cite repositories.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild size="lg">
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
              <Button asChild size="lg" variant="outline">
                <a href="#sample">
                  See a sample report <ArrowDown aria-hidden="true" className="size-4" />
                </a>
              </Button>
            </div>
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
                · static snapshot
              </p>
            </div>
            <Report result={demo} shareable={false} history={false} />
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
