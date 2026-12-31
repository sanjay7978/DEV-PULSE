import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { FreeAnalysis } from "@/components/analyzer/free-analysis";
import { Report } from "@/components/report/report";
import { AppShell } from "@/components/shell/app-shell";
import { Button } from "@/components/ui/button";
import { getStoredReport } from "@/lib/analysis-cache";
import { authLoginHref } from "@/lib/auth-return";
import { isOptedOut } from "@/lib/opt-out";
import { partialCaption } from "@/lib/partial-score";
import { getSessionUser } from "@/lib/auth";
import { githubUsernameSchema } from "@/lib/schemas";
import { SCORING_VERSION } from "@/engine";
import { isRoleId } from "@/engine/roles";

type Params = Promise<{ username: string }>;
type SearchParams = Promise<{ role?: string | string[]; run?: string | string[] }>;

// One DB read per request, shared by generateMetadata and the page.
const loadReport = cache(async (raw: string) => {
  const parsed = githubUsernameSchema.safeParse(raw);
  if (!parsed.success) return { username: null, report: null };
  return { username: parsed.data, report: await getStoredReport(parsed.data) };
});

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { username, report } = await loadReport((await params).username);
  // Reports are automated assessments of real people: shareable by link, never indexed.
  const robots = { index: false, follow: false };
  if (!username) return { title: "Report not found", robots };
  if (!report) return { title: `@${username}: no report yet`, robots };

  const name = report.profile.name ?? report.profile.username;
  const title = `${name} — ${report.score}/100`;
  const caption = partialCaption(report.partial);
  const description = `${caption ? `${caption}. ` : ""}${report.summary}`.slice(0, 200);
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
  const { role, run } = await searchParams;
  if (!username) notFound();
  // The landing search adds ?run=1 for visitors; with a report already stored there's nothing to run.
  if (report && run !== undefined) redirect(`/report/${encodeURIComponent(username.toLowerCase())}`);
  const user = await getSessionUser();
  const signedIn = Boolean(user);
  const removed = !report && (await isOptedOut(username));

  return (
    <>
      <AppShell user={user}>
        {report ? (
          <>
            {report.meta.scoringVersion !== SCORING_VERSION && (
              <aside className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4 text-sm">
                <p>Saved snapshot from {report.meta.analyzedAt.slice(0, 10)} · scoring version {report.meta.scoringVersion}</p>
                {signedIn ? (
                  <Button asChild size="sm">
                    <Link href={`/dashboard?u=${encodeURIComponent(username)}`}>Run with current scoring</Link>
                  </Button>
                ) : (
                  <Button asChild size="sm">
                    <Link href={authLoginHref(`/dashboard?u=${encodeURIComponent(username)}`)}>Sign in to refresh</Link>
                  </Button>
                )}
              </aside>
            )}
            <Report result={report} headingLevel="h1" initialRole={isRoleId(role) ? role : "general"} interviewQuestions={signedIn} />
            <p className="mt-10 text-center text-xs text-subtle-foreground" data-print-hide>
              Is this your GitHub account?{" "}
              <Link href={`/remove-report?u=${encodeURIComponent(report.profile.username)}`} className="underline underline-offset-2 hover:text-foreground">
                Remove this report
              </Link>
            </p>
          </>
        ) : removed ? (
          <div className="mx-auto max-w-lg rounded-xl border border-border bg-card p-8 text-center" data-testid="report-removed">
            <h1 className="text-2xl font-semibold tracking-tight">No report for @{username}</h1>
            <p className="mt-3 text-sm text-muted-foreground">The owner of this GitHub account asked not to have one.</p>
          </div>
        ) : !signedIn ? (
          <FreeAnalysis username={username} autoStart={run === "1"} />
        ) : (
          <div className="mx-auto max-w-lg rounded-xl border border-border bg-card p-8 text-center">
            <p className="text-sm font-semibold">No report yet</p>
            <h1 className="mt-2 font-display text-4xl">@{username}</h1>
            <p className="mt-3 text-sm text-muted-foreground">
              Nobody has analyzed this profile yet. It usually takes under a minute.
            </p>
            <Button asChild className="mt-6">
              <Link href={`/dashboard?u=${encodeURIComponent(username)}`}>Analyze @{username}</Link>
            </Button>
          </div>
        )}
      </AppShell>
    </>
  );
}
