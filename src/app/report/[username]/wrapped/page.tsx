import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { SiteFooter, SiteHeader } from "@/components/site-header";
import { CardSummary } from "@/components/wrapped/slides";
import { WrappedButton } from "@/components/wrapped/wrapped-button";
import { WrappedPlayer } from "@/components/wrapped/wrapped-player";
import { getStoredReport } from "@/lib/analysis-cache";
import { getSessionUser } from "@/lib/auth";
import { githubUsernameSchema } from "@/lib/schemas";
import { formatRange, wrappedStats } from "@/lib/wrapped";

type Params = Promise<{ username: string }>;

const loadReport = cache(async (raw: string) => {
  const parsed = githubUsernameSchema.safeParse(decodeURIComponent(raw));
  if (!parsed.success) return { username: null, report: null };
  return { username: parsed.data, report: await getStoredReport(parsed.data) };
});

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { report } = await loadReport((await params).username);
  const robots = { index: false, follow: false };
  if (!report) return { title: "Wrapped not found", robots };
  const stats = wrappedStats(report);
  const title = `${stats.name}'s year in code`;
  const description = `${stats.archetype.title}. ${stats.archetype.evidence} DevPulse Wrapped, built from public GitHub data.`;
  return {
    title,
    description,
    robots,
    openGraph: { title: `${title} · DevPulse Wrapped`, description, type: "profile" },
    twitter: { card: "summary_large_image", title: `${title} · DevPulse Wrapped`, description },
  };
}

/** A shareable link straight into someone's Wrapped story; the poster stays behind it. */
export default async function WrappedPage({ params }: { params: Params }) {
  const { username, report } = await loadReport((await params).username);
  if (!username) notFound();
  if (!report) redirect(`/report/${encodeURIComponent(username.toLowerCase())}`);
  const signedIn = Boolean(await getSessionUser());
  const stats = wrappedStats(report);
  const slug = report.profile.username.toLowerCase();

  return (
    <>
      <SiteHeader signedIn={signedIn} />
      <main id="main" className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
        <section className="relative mx-auto max-w-xl overflow-hidden rounded-3xl bg-night p-8 text-night-foreground shadow-2xl sm:p-10">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -left-24 -top-24 size-96 rounded-full opacity-40 blur-3xl"
            style={{ background: "radial-gradient(circle, var(--star-2), transparent 60%)" }}
          />
          <div className="relative">
            <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-night-muted">
              DevPulse Wrapped{stats.from && stats.to ? ` · ${formatRange(stats.from, stats.to)}` : ""}
            </p>
            <h1 className="mt-4 font-display text-5xl leading-[0.95] sm:text-6xl">
              {stats.name}&apos;s <span className="italic text-[color:var(--star-2)]">year in code</span>
            </h1>
            <p className="mt-6 font-display text-3xl italic text-[color:var(--star-3)]">{stats.archetype.title}</p>
            <p className="mt-2 text-sm text-night-muted">{stats.archetype.evidence}</p>
            <div className="mt-8">
              <CardSummary stats={stats} />
            </div>
            <div className="mt-10 flex flex-wrap items-center gap-4">
              <WrappedButton label="Play the story" />
              <Link href={`/report/${slug}`} className="text-sm text-night-muted underline-offset-4 hover:text-night-foreground hover:underline">
                See the full report
              </Link>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
      <WrappedPlayer
        report={{
          profile: report.profile,
          score: report.score,
          activity: report.activity,
          projects: report.projects,
          languageShare: report.languageShare,
          technologies: report.technologies,
        }}
        cardUrl={`/api/wrapped/${slug}/card`}
        shareUrl={`/report/${slug}/wrapped`}
        autoOpen
      />
    </>
  );
}
