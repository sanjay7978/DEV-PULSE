import type { DevCard } from "@/lib/dev-card";
import { countNote, type OriginStory, storyWords } from "@/lib/origin-story";
import type { thenNow } from "@/lib/then-now";
import { formatDay, wrappedStats } from "@/lib/wrapped";
import { LastYear, type YearInCode } from "./last-year";
import { StoryEnding } from "./story-ending";
import { StoryTimeline } from "./story-timeline";
import { ThenNow } from "./then-now";

/** Year in code: the last 12 months, then every year as a timeline, and the ending. Shared by real reports and the landing sample. */
export function StoryPage({
  story,
  reportPath,
  repoUrl,
  reportUrl,
  year,
  card,
  pair,
}: {
  story: OriginStory;
  /** Where "Show me the code" and "full report" go; null hides proof links. */
  reportPath: string | null;
  repoUrl: (repo: string) => string | null;
  reportUrl: string;
  /** The last 12 months; absent when GitHub returned no contribution calendar. */
  year?: YearInCode;
  /** For the archetype card's frame and back. */
  card: DevCard;
  /** "Then vs now"; null when either side has nothing good to show. */
  pair: ReturnType<typeof thenNow>;
}) {
  const words = storyWords(story);
  const note = countNote(story.count);
  const stats = year ? wrappedStats(year.report) : null;
  return (
    <div className="space-y-14">
      {/* Clip, not hidden: hidden makes this its own scroller, and the calendar's scroll timeline would follow it instead of the page. */}
      <section className="relative overflow-clip rounded-3xl bg-night px-6 py-10 text-night-foreground shadow-2xl sm:px-10 sm:py-14" data-testid="story-hero">
        <div aria-hidden="true" className="pointer-events-none absolute -left-24 -top-32 size-[28rem] rounded-full opacity-30 blur-3xl" style={{ background: "radial-gradient(circle, var(--contrib-3), transparent 65%)" }} />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-40 right-0 size-[26rem] rounded-full opacity-25 blur-3xl" style={{ background: "radial-gradient(circle, var(--star-2), transparent 65%)" }} />
        <div className="relative">
          <h1 className="text-4xl font-semibold tracking-tight sm:text-6xl">
            {words.title}
          </h1>
          <p className="mt-4 max-w-2xl text-lg text-night-muted">
            {story.span ? `${story.span.label} of building, from ${formatDay(story.span.from, true)} to today, told by the code.` : "Every story starts with a first project."}
          </p>
          <dl className="mt-8 grid max-w-sm grid-cols-2 gap-4">
            {[
              [String(story.today.projects), "original projects"],
              [String(story.today.technologies), "skills in code"],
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
          {year && <LastYear year={year} timeline={words.timeline} />}
        </div>
      </section>

      <section aria-labelledby="story-timeline" className="space-y-8">
        <div>
          <h2 id="story-timeline" className="scroll-mt-24 text-2xl font-semibold tracking-tight">
            {words.timeline}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">From the first project to today, with the code behind each milestone.</p>
          {note && (
            <p className="mt-1 max-w-3xl text-sm text-muted-foreground" data-testid="story-count">
              {note}
            </p>
          )}
        </div>
        <StoryTimeline story={story} calendar={stats?.from ? { days: stats.days, from: stats.from } : null} reportPath={reportPath} repoUrl={repoUrl} />
      </section>

      {pair && <ThenNow pair={pair} repoUrl={repoUrl} />}

      <StoryEnding story={story} year={year} card={card} reportUrl={reportUrl} />

      <p className="text-center text-xs text-subtle-foreground">
        Milestone dates come from commit history: the day, on the author&apos;s own clock, of the commit that added the package, config file, tests or workflow. &ldquo;Started&rdquo; is when the repository
        was created, or its earliest dated commit here if that is older. Where no commit settles the date, the page says which project it is in instead. Only original projects that are mostly this
        developer&apos;s own work count, and only technologies found in code, never in a README.
        Commit messages and code are shown as they were written; lines that could hold a secret are left out.
      </p>
    </div>
  );
}
