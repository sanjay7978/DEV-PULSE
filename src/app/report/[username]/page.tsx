import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { Report } from "@/components/report/report";
import { scoreBand } from "@/components/report/score-gauge";
import { SiteFooter, SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { getStoredReport } from "@/lib/analysis-cache";
import { getSessionUser } from "@/lib/auth";
import { githubUsernameSchema } from "@/lib/schemas";
import { isRoleId } from "@/engine/roles";

type Params = Promise<{ username: string }>;
type SearchParams = Promise<{ role?: string | string[] }>;

// One DB read per request, shared by generateMetadata and the page.
const loadReport = cache(async (raw: string) => {
  const parsed = githubUsernameSchema.safeParse(decodeURIComponent(raw));
  if (!parsed.success) return { username: null, report: null };
  return { username: parsed.data, report: await getStoredReport(parsed.data) };
});

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { username, report } = await loadReport((await params).username);
  // Reports are automated assessments of real people: shareable by link, never indexed.
  const robots = { index: false, follow: false };
  if (!username || !report) return { title: "Report not found", robots };

  const name = report.profile.name ?? report.profile.username;
  const title = `${name} — ${report.score}/100`;
  const description = `${scoreBand(report.score)}. ${report.summary}`.slice(0, 200);
  return {
    title,
    description,
    robots,
    openGraph: { title: `${title} · DevPulse AI`, description, type: "profile" },
    twitter: { card: "summary_large_image", title: `${title} · DevPulse AI`, description },
  };
}

export default async function ReportPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const { username, report } = await loadReport((await params).username);
  const { role } = await searchParams;
  if (!username) notFound();
  const signedIn = Boolean(await getSessionUser());

  return (
    <>
      <SiteHeader signedIn={signedIn} />
      <main id="main" className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
        {report ? (
          <Report result={report} headingLevel="h1" initialRole={isRoleId(role) ? role : "general"} interviewQuestions={signedIn} />
        ) : (
          <div className="mx-auto max-w-lg rounded-xl border border-border bg-card p-8 text-center">
            <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-subtle-foreground">No report yet</p>
            <h1 className="mt-2 font-display text-4xl">@{username}</h1>
            <p className="mt-3 text-sm text-muted-foreground">
              Nobody has analyzed this profile with the current scoring version. Sign in to generate the report. It takes about 15 seconds.
            </p>
            <Button asChild className="mt-6">
              {signedIn ? (
                <Link href={`/dashboard?u=${encodeURIComponent(username)}`}>Analyze @{username}</Link>
              ) : (
                <a href="/api/auth/login">Sign in to analyze</a>
              )}
            </Button>
          </div>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
