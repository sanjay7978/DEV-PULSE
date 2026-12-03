import { ArrowLeft, Music, Sparkles } from "lucide-react";
import Link from "next/link";
import { ScoreGauge } from "@/components/report/score-gauge";
import type { OriginStory } from "@/lib/origin-story";
import { formatDay, pluralize } from "@/lib/wrapped";
import { StoryTimeline } from "./story-timeline";
import { YearToggle, type YearInCode } from "./year-toggle";

/** The whole story page body: hero, timeline and the ending. Shared by real reports and the landing sample. */
export function StoryPage({
  story,
  reportPath,
  repoUrl,
  links,
  year,
  storyUrl,
}: {
  story: OriginStory;
  /** Where "Show me the code" and "full report" go; null hides proof links. */
  reportPath: string | null;
  repoUrl: (repo: string) => string | null;
  links: { report: string; wrapped: string | null; symphony: string | null };
  /** Enables the "This year" view (the Wrapped story) on this page. */
  year?: YearInCode;
  storyUrl?: string;
}) {
  const years = story.span ? new Date(`${story.span.to}T00:00:00Z`).getUTCFullYear() - new Date(`${story.span.from}T00:00:00Z`).getUTCFullYear() + 1 : 0;
  return (
    <div className="space-y-14">
      <section className="relative overflow-hidden rounded-3xl bg-night px-6 py-10 text-night-foreground shadow-2xl sm:px-10 sm:py-14" data-testid="story-hero">
        <div aria-hidden="true" className="pointer-events-none absolute -left-24 -top-32 size-[28rem] rounded-full opacity-30 blur-3xl" style={{ background: "radial-gradient(circle, var(--contrib-3), transparent 65%)" }} />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-40 right-0 size-[26rem] rounded-full opacity-25 blur-3xl" style={{ background: "radial-gradient(circle, var(--star-2), transparent 65%)" }} />
        <div className="relative">
          <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-night-muted">Year in code</p>
          {year && storyUrl && <YearToggle year={year} storyUrl={storyUrl} />}
          <h1 className="mt-3 text-4xl font-semibold tracking-tight sm:text-6xl">
            {story.name}&apos;s origin story
          </h1>
          <p className="mt-4 max-w-2xl text-lg text-night-muted">
            {story.span ? `${story.span.label} of building, from ${formatDay(story.span.from, true)} to today, told by the code.` : "Every story starts with a first project."}
          </p>
          <dl className="mt-8 grid max-w-lg grid-cols-3 gap-4">
            {[
              [String(story.today.projects), "original projects"],
              [String(story.today.technologies), "skills in code"],
              [String(years), years === 1 ? "year" : "years"],
            ].map(([value, label]) => (
              <div key={label}>
                <dt className="sr-only">{label}</dt>
                <dd>
                  <span className="block font-display text-4xl font-semibold tabular-nums">{value}</span>
                  <span className="text-xs text-night-muted">{label}</span>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <StoryTimeline story={story} reportPath={reportPath} repoUrl={repoUrl} />

      <section className="gh-box flex flex-col items-center gap-5 p-8 text-center sm:flex-row sm:text-left" data-testid="story-ending">
        <ScoreGauge score={story.today.score} size={128} />
        <div className="flex-1">
          <p className="text-sm font-semibold">To be continued</p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight">
            {story.today.rarity} · {story.today.level}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {pluralize(story.today.projects, "original project")} and {pluralize(story.today.technologies, "technology", "technologies")} proven in code so far. The next chapter is the next commit.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2 sm:justify-start">
            <Link href={links.report} className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border px-3 text-sm font-medium hover:bg-muted">
              <ArrowLeft aria-hidden="true" className="size-4" />
              Full report
            </Link>
            {links.wrapped && (
              <Link href={links.wrapped} className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border px-3 text-sm font-medium hover:bg-muted">
                <Sparkles aria-hidden="true" className="size-4" />
                The last year, as a story
              </Link>
            )}
            {links.symphony && (
              <Link href={links.symphony} className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border px-3 text-sm font-medium hover:bg-muted">
                <Music aria-hidden="true" className="size-4" />
                Hear it as music
              </Link>
            )}
          </div>
        </div>
      </section>

      <p className="text-center text-xs text-subtle-foreground">
        Dates are when each repository was created, among the repositories DevPulse inspects. Only original projects that are mostly this developer&apos;s own work count, and only technologies found in
        code, never in a README.
      </p>
    </div>
  );
}
