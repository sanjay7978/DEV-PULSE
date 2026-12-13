import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { AppShell } from "@/components/shell/app-shell";
import { SymphonyButton } from "@/components/symphony/symphony-button";
import { SymphonyPlayer } from "@/components/symphony/symphony-player";
import { getStoredReport } from "@/lib/analysis-cache";
import { getSessionUser } from "@/lib/auth";
import { githubUsernameSchema } from "@/lib/schemas";
import { compose, explainScore } from "@/lib/symphony";
import { decodeParam } from "@/lib/route-param";

type Params = Promise<{ username: string }>;

const loadReport = cache(async (raw: string) => {
  const parsed = githubUsernameSchema.safeParse(decodeParam(raw));
  if (!parsed.success) return { username: null, report: null };
  return { username: parsed.data, report: await getStoredReport(parsed.data) };
});

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { report } = await loadReport((await params).username);
  const robots = { index: false, follow: false };
  if (!report) return { title: "Symphony not found", robots };
  const score = compose(report);
  const name = report.profile.name ?? report.profile.username;
  const title = `${name}'s year, as music`;
  const description = score
    ? `A ${score.bpm} bpm piece in ${score.key.name} ${score.mode}: ${score.stats.activeDays} notes, one for every day of contributions. DevPulse Code symphony.`
    : "DevPulse Code symphony: a year of contributions played as music.";
  return {
    title,
    description,
    robots,
    openGraph: { title: `${title} · DevPulse`, description, type: "music.song" },
    twitter: { card: "summary_large_image", title: `${title} · DevPulse`, description },
  };
}

/** A shareable link straight into someone's symphony; the player opens on arrival. */
export default async function SymphonyPage({ params }: { params: Params }) {
  const { username, report } = await loadReport((await params).username);
  if (!username) notFound();
  if (!report) redirect(`/report/${encodeURIComponent(username.toLowerCase())}`);
  const user = await getSessionUser();
  const slug = report.profile.username.toLowerCase();
  const score = compose(report);
  const name = report.profile.name ?? report.profile.username;

  return (
    <>
      <AppShell user={user}>
        <section className="relative mx-auto max-w-2xl overflow-hidden rounded-3xl bg-night p-8 text-night-foreground shadow-2xl sm:p-10">
          <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 size-96 rounded-full opacity-35 blur-3xl" style={{ background: "radial-gradient(circle, var(--contrib-3), transparent 60%)" }} />
          <div className="relative">
            <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-night-muted">DevPulse Code symphony</p>
            <h1 className="mt-4 text-4xl font-semibold tracking-tight sm:text-5xl">{name}&apos;s year, as music</h1>
            {score ? (
              <ul className="mt-6 space-y-2 text-sm text-night-muted">
                {explainScore(score)
                  .slice(0, 3)
                  .map((line) => (
                    <li key={line.label}>
                      <span className="font-medium text-night-foreground">{line.label}.</span> {line.text}
                    </li>
                  ))}
              </ul>
            ) : (
              <p className="mt-6 text-sm text-night-muted">GitHub didn&apos;t return a contribution calendar for this profile, so there&apos;s nothing to play yet.</p>
            )}
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <SymphonyButton label="Open the player" />
              <Link href={`/report/${slug}`} className="text-sm text-night-muted underline-offset-4 hover:text-night-foreground hover:underline">
                See the full report
              </Link>
            </div>
          </div>
        </section>
      </AppShell>
      <SymphonyPlayer
        report={{ profile: report.profile, score: report.score, activity: report.activity, languageShare: report.languageShare, technologies: report.technologies }}
        shareUrl={`/report/${slug}/symphony`}
        autoOpen
      />
    </>
  );
}
