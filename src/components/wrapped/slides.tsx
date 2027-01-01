/* eslint-disable @next/next/no-img-element -- GitHub avatars; next/image would need a remote pattern for one small image. */
import { formatDay, formatRange, pluralize, type SlideId, WEEKDAYS, type WrappedStats } from "@/lib/wrapped";
import { cn } from "@/lib/utils";
import { Heatmap } from "./heatmap";
import { easeBack, easeOut, rise, seeded, span, STAR_COLORS } from "./motion";

export interface SlideProps {
  stats: WrappedStats;
  /** 0 → 1 through the slide; 1 under reduced motion. */
  p: number;
}

/** Each slide's accent: the colour of its glow and its highlights. */
export const SLIDE_ACCENTS: Record<SlideId, string> = {
  intro: "var(--star-2)",
  total: "var(--star-1)",
  streak: "var(--star-3)",
  rhythm: "var(--star-5)",
  peak: "var(--star-4)",
  languages: "var(--star-2)",
  "new-projects": "var(--star-5)",
  project: "var(--star-1)",
  archetype: "var(--star-3)",
  card: "var(--star-1)",
};

function Eyebrow({ children, p, at = 0 }: { children: React.ReactNode; p: number; at?: number }) {
  return (
    <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-night-muted" style={rise(p, at)}>
      {children}
    </p>
  );
}

/** A slide's layout: its content centred in the space, and where the numbers come from underneath. */
function Frame({ children, p, note }: { children: React.ReactNode; p: number; note?: string }) {
  return (
    <div className="flex flex-[1_0_auto] flex-col">
      <div className="my-auto py-2">{children}</div>
      {note && (
        <p className="pt-6 font-mono text-[10.5px] leading-relaxed text-night-muted/80" style={rise(p, 0.55, 0.2)}>
          {note}
        </p>
      )}
    </div>
  );
}

function count(value: number, p: number) {
  return Math.round(value * easeOut(p)).toLocaleString("en-US");
}

function Title({ children, className, style }: { children: React.ReactNode; className?: string; style?: React.CSSProperties }) {
  return (
    <h2 className={cn("font-editorial leading-[0.95] tracking-tight text-night-foreground", className)} style={style}>
      {children}
    </h2>
  );
}

function Intro({ stats, p }: SlideProps) {
  const ring = easeOut(span(p, 0.15, 0.55));
  return (
    <Frame p={p}>
      <div className="relative mb-8 size-24" style={rise(p, 0.1, 0.2)}>
        <svg viewBox="0 0 100 100" className="absolute -inset-2 size-28 -rotate-90" aria-hidden="true">
          <circle cx="50" cy="50" r="46" fill="none" stroke="var(--star-2)" strokeWidth="2.5" strokeDasharray={`${289 * ring} 289`} strokeLinecap="round" />
        </svg>
        <img src={stats.avatarUrl} alt="" width={96} height={96} className="size-24 rounded-full border border-night-border object-cover" />
      </div>
      <Eyebrow p={p} at={0.2}>
        @{stats.username}
      </Eyebrow>
      <Title className="mt-3 text-[clamp(3rem,13vw,4.6rem)]" style={rise(p, 0.28, 0.16)}>
        Your year
        <br />
        <span className="italic text-[color:var(--star-2)]">in code</span>
      </Title>
      {stats.from && stats.to && (
        <p className="mt-5 font-mono text-sm text-night-muted" style={rise(p, 0.45)}>
          {formatRange(stats.from, stats.to)}
        </p>
      )}
    </Frame>
  );
}

function Total({ stats, p }: SlideProps) {
  const counted = span(p, 0.08, 0.5);
  return (
    <Frame p={p} note="From your GitHub contribution calendar: commits, pull requests, issues and reviews.">
      <Eyebrow p={p}>This year you made</Eyebrow>
      <Title className="mt-4 text-[clamp(4.5rem,24vw,8rem)] tabular-nums text-[color:var(--star-1)]" style={rise(p, 0.02)}>
        {count(stats.total, counted)}
      </Title>
      <p className="mt-2 text-2xl text-night-foreground" style={rise(p, 0.1)}>
        {stats.total === 1 ? "contribution" : "contributions"}
      </p>
      <p className="mt-1 text-night-muted" style={rise(p, 0.3)}>
        on <span className="font-semibold text-night-foreground">{pluralize(Math.round(stats.activeDays * easeOut(span(p, 0.3, 0.6))), "day")}</span>
      </p>
      {stats.from && (
        <div className="mt-8 rounded-xl border border-night-border/70 bg-night/60 p-3" style={rise(p, 0.2)}>
          <Heatmap days={stats.days} from={stats.from} reveal={easeOut(span(p, 0.2, 0.85))} className="h-auto w-full" />
        </div>
      )}
    </Frame>
  );
}

function Streak({ stats, p }: SlideProps) {
  const streak = stats.longestStreak;
  if (!streak || !stats.from) return null;
  const start = Math.round((Date.parse(streak.start) - Date.parse(stats.from)) / 86_400_000);
  const end = start + streak.length - 1;
  const lit = easeOut(span(p, 0.2, 0.7));
  const shownDays = Math.min(streak.length, 21);
  return (
    <Frame p={p} note="A day counts when the calendar shows at least one contribution.">
      <Eyebrow p={p}>Your longest streak</Eyebrow>
      <div className="mt-4 flex items-baseline gap-3" style={rise(p, 0.05)}>
        <Title className="text-[clamp(5rem,28vw,9rem)] tabular-nums text-[color:var(--star-3)]">{count(streak.length, span(p, 0.1, 0.6))}</Title>
        <span className="text-2xl text-night-foreground">days in a row</span>
      </div>
      <p className="mt-1 font-mono text-sm text-night-muted" style={rise(p, 0.25)}>
        {formatDay(streak.start)} → {formatDay(streak.end, true)}
      </p>
      <div className="mt-8 flex flex-wrap gap-1.5" aria-hidden="true">
        {Array.from({ length: shownDays }, (_, index) => {
          const on = index < lit * shownDays;
          return (
            <span
              key={index}
              className="size-4 rounded-full transition-none"
              style={{
                background: on ? "var(--star-3)" : "var(--night-border)",
                boxShadow: on ? "0 0 12px var(--star-3)" : undefined,
                transform: `scale(${on ? 1 : 0.7})`,
              }}
            />
          );
        })}
        {streak.length > shownDays && <span className="self-center font-mono text-xs text-night-muted">+{streak.length - shownDays}</span>}
      </div>
      <div className="mt-8 rounded-xl border border-night-border/70 bg-night/60 p-3" style={rise(p, 0.3)}>
        <Heatmap days={stats.days} from={stats.from} highlight={{ start, end, amount: lit }} className="h-auto w-full" />
      </div>
      {stats.currentStreak >= 2 && (
        <p className="mt-4 text-sm text-night-muted" style={rise(p, 0.6)}>
          And it&apos;s not over: you&apos;re on a {stats.currentStreak}-day run right now.
        </p>
      )}
    </Frame>
  );
}

function Rhythm({ stats, p }: SlideProps) {
  const busiest = stats.busiestWeekday ?? 0;
  const max = Math.max(1, ...stats.weekdays);
  const grow = span(p, 0.25, 0.75);
  return (
    <Frame p={p} note="Contributions per weekday, in UTC, as GitHub records them.">
      <Eyebrow p={p}>Your rhythm</Eyebrow>
      <Title className="mt-4 text-[clamp(2.6rem,11vw,4rem)]" style={rise(p, 0.05)}>
        You&apos;re a
        <br />
        <span className="italic text-[color:var(--star-5)]">{WEEKDAYS[busiest]}</span> coder
      </Title>
      <div className="mt-10 flex h-44 items-end gap-2.5" aria-hidden="true">
        {stats.weekdays.map((value, index) => {
          const t = easeBack(span(grow, index * 0.07, index * 0.07 + 0.5));
          const top = index === busiest;
          return (
            <div key={WEEKDAYS[index]} className="flex h-full flex-1 flex-col items-center justify-end gap-2">
              <span className="font-mono text-[10px] tabular-nums text-night-muted" style={{ opacity: t > 0.9 ? 1 : 0 }}>
                {value}
              </span>
              <div
                className="w-full rounded-t-md"
                style={{
                  height: `${Math.max(3, (value / max) * 100 * t)}%`,
                  background: top ? "var(--star-5)" : "color-mix(in oklab, var(--night-foreground) 22%, transparent)",
                  boxShadow: top ? "0 0 24px color-mix(in oklab, var(--star-5) 60%, transparent)" : undefined,
                }}
              />
              <span className={cn("font-mono text-[11px]", top ? "text-night-foreground" : "text-night-muted")}>{WEEKDAYS[index].slice(0, 2)}</span>
            </div>
          );
        })}
      </div>
      {stats.weekendShare >= 0.3 && (
        <p className="mt-6 text-night-muted" style={rise(p, 0.6)}>
          <span className="font-semibold text-night-foreground">{Math.round(stats.weekendShare * 100)}%</span> of it happened on weekends.
        </p>
      )}
    </Frame>
  );
}

function Peak({ stats, p }: SlideProps) {
  if (stats.busiestMonth === null || !stats.bestDay) return null;
  const month = stats.months[stats.busiestMonth];
  const max = Math.max(1, ...stats.months.map((item) => item.total));
  const grow = span(p, 0.15, 0.6);
  const pop = easeBack(span(p, 0.5, 0.68));
  return (
    <Frame p={p} note="Monthly totals from your contribution calendar.">
      <Eyebrow p={p}>Your peak</Eyebrow>
      <Title className="mt-4 text-[clamp(2.6rem,11vw,4rem)]" style={rise(p, 0.05)}>
        <span className="italic text-[color:var(--star-4)]">{month.name}</span>
        <br />
        was on fire
      </Title>
      <p className="mt-3 text-night-muted" style={rise(p, 0.15)}>
        {pluralize(month.total, "contribution")}, your biggest month.
      </p>
      <div className="mt-8 flex h-36 items-end gap-1.5" aria-hidden="true">
        {stats.months.map((item, index) => {
          const t = easeOut(span(grow, index * 0.04, index * 0.04 + 0.45));
          const top = index === stats.busiestMonth;
          return (
            <div key={item.key} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
              <div
                className="w-full rounded-t"
                style={{
                  height: `${Math.max(2, (item.total / max) * 100 * t)}%`,
                  background: top ? "var(--star-4)" : "color-mix(in oklab, var(--night-foreground) 20%, transparent)",
                  boxShadow: top ? "0 0 20px color-mix(in oklab, var(--star-4) 55%, transparent)" : undefined,
                }}
              />
              <span className={cn("font-mono text-[9px]", top ? "text-night-foreground" : "text-night-muted")}>{item.label.slice(0, 1)}</span>
            </div>
          );
        })}
      </div>
      <div
        className="mt-8 flex items-center gap-4 rounded-2xl border border-night-border bg-night/70 p-4"
        style={{ opacity: Math.min(1, pop), transform: `scale(${0.85 + 0.15 * pop})`, transformOrigin: "left center" }}
      >
        <span className="font-editorial text-5xl tabular-nums text-[color:var(--star-4)]">{stats.bestDay.count}</span>
        <span className="text-sm text-night-muted">
          contributions on <span className="font-semibold text-night-foreground">{formatDay(stats.bestDay.date, true)}</span>, your biggest single day.
        </span>
      </div>
    </Frame>
  );
}

function Languages({ stats, p }: SlideProps) {
  const [top] = stats.languages;
  return (
    <Frame p={p} note="Share of code across your original repositories (markup and config excluded).">
      <Eyebrow p={p}>You spoke</Eyebrow>
      <Title className="mt-4 text-[clamp(2.6rem,12vw,4.4rem)]" style={rise(p, 0.05)}>
        {stats.languages.length === 1 ? (
          <span className="italic text-[color:var(--star-2)]">{top.name}</span>
        ) : (
          <>
            {stats.languages.length} languages,
            <br />
            mostly <span className="italic text-[color:var(--star-2)]">{top.name}</span>
          </>
        )}
      </Title>
      <ol className="mt-10 space-y-4">
        {stats.languages.map((language, index) => {
          const t = easeOut(span(p, 0.2 + index * 0.06, 0.6 + index * 0.06));
          const color = STAR_COLORS[(index + 1) % STAR_COLORS.length];
          return (
            <li key={language.name} style={rise(p, 0.15 + index * 0.06)}>
              <div className="mb-1.5 flex items-baseline justify-between text-sm">
                <span className="font-medium text-night-foreground">{language.name}</span>
                <span className="font-mono tabular-nums text-night-muted">{Math.round(language.share * 100 * t)}%</span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-night-border/70">
                <div className="h-full rounded-full" style={{ width: `${language.share * 100 * t}%`, background: color, boxShadow: `0 0 14px ${color}` }} />
              </div>
            </li>
          );
        })}
      </ol>
    </Frame>
  );
}

const MAX_NAMED = 6;

function NewProjects({ stats, p }: SlideProps) {
  const projects = stats.newProjects;
  const random = seeded(`${stats.username}:new`);
  const stars = projects.map((project, index) => ({ project, x: 6 + random() * 88, y: 8 + random() * 80, size: 3 + random() * 4, color: STAR_COLORS[index % STAR_COLORS.length] }));
  const born = easeOut(span(p, 0.15, 0.7)) * projects.length;
  return (
    <Frame p={p} note="Original repositories created in this window and mostly their own work, from the ones DevPulse inspected.">
      <Eyebrow p={p}>New in your sky</Eyebrow>
      <Title className="mt-4 text-[clamp(2.6rem,12vw,4.4rem)]" style={rise(p, 0.05)}>
        <span className="tabular-nums text-[color:var(--star-5)]">{Math.round(born)}</span> new
        <br />
        {projects.length === 1 ? "project" : "projects"} took off
      </Title>
      <div className="relative mt-6 h-40 overflow-hidden rounded-2xl border border-night-border/60" aria-hidden="true">
        {stars.map((star, index) => {
          const t = easeBack(span(born, index, index + 1));
          return (
            <span
              key={star.project.name}
              className="absolute rounded-full"
              style={{
                left: `${star.x}%`,
                top: `${star.y}%`,
                width: star.size * 2,
                height: star.size * 2,
                background: star.color,
                boxShadow: `0 0 ${10 + star.size * 3}px ${star.color}`,
                opacity: Math.min(1, t),
                transform: `translate(-50%, -50%) scale(${t})`,
              }}
            />
          );
        })}
      </div>
      <ul className="mt-5 flex flex-wrap gap-1.5">
        {projects.slice(0, MAX_NAMED).map((project, index) => (
          <li key={project.name} className="rounded-full border border-night-border bg-night/70 px-2.5 py-1 font-mono text-[11px] text-night-foreground" style={rise(p, 0.3 + index * 0.05)}>
            {project.name}
          </li>
        ))}
        {projects.length > MAX_NAMED && (
          <li className="px-1 py-1 font-mono text-[11px] text-night-muted" style={rise(p, 0.3 + MAX_NAMED * 0.05)}>
            +{projects.length - MAX_NAMED} more
          </li>
        )}
      </ul>
    </Frame>
  );
}

function Project({ stats, p }: SlideProps) {
  const project = stats.projectOfYear;
  if (!project) return null;
  return (
    <Frame p={p} note="The original project pushed this year with the most commits. Technologies are the ones backed by its code.">
      <Eyebrow p={p}>Project of the year</Eyebrow>
      <div className="mt-6 rounded-3xl border border-night-border bg-night/70 p-6 shadow-[0_0_60px_-20px_var(--star-1)]" style={rise(p, 0.08, 0.18)}>
        <Title className="break-words text-[clamp(2rem,9vw,3.2rem)] [overflow-wrap:anywhere]">{project.name}</Title>
        {project.description && <p className="mt-4 line-clamp-4 text-sm leading-relaxed text-night-muted">{project.description}</p>}
        {project.technologies.length > 0 && (
          <ul className="mt-5 flex flex-wrap gap-1.5">
            {project.technologies.slice(0, 8).map((technology, index) => {
              const t = easeBack(span(p, 0.35 + index * 0.04, 0.47 + index * 0.04));
              return (
                <li
                  key={technology}
                  className="rounded-full px-2.5 py-1 text-xs font-medium text-night"
                  style={{ background: STAR_COLORS[index % STAR_COLORS.length], opacity: Math.min(1, t), transform: `scale(${t})` }}
                >
                  {technology}
                </li>
              );
            })}
          </ul>
        )}
        {project.commits !== null && project.commits > 0 && (
          <p className="mt-5 font-mono text-xs text-night-muted" style={rise(p, 0.5)}>
            {pluralize(project.commits, "commit")} on the default branch
          </p>
        )}
      </div>
    </Frame>
  );
}

function Archetype({ stats, p }: SlideProps) {
  const reveal = easeBack(span(p, 0.28, 0.48));
  const burst = span(p, 0.28, 0.7);
  return (
    <Frame p={p}>
      <Eyebrow p={p}>Your developer archetype</Eyebrow>
      <div className="relative mt-8">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-1/3 top-1/2 size-64 -translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{
            background: "radial-gradient(circle, color-mix(in oklab, var(--star-3) 55%, transparent), transparent 65%)",
            opacity: burst > 0 ? 1 - burst * 0.6 : 0,
            transform: `translate(-50%, -50%) scale(${0.4 + burst * 1.4})`,
          }}
        />
        <Title
          className="relative text-[clamp(3rem,14vw,5rem)] italic text-[color:var(--star-3)]"
          style={{ opacity: Math.min(1, reveal), transform: `scale(${0.7 + 0.3 * reveal})`, transformOrigin: "left center" }}
        >
          {stats.archetype.title}
        </Title>
      </div>
      <p className="mt-5 text-xl text-night-foreground" style={rise(p, 0.45)}>
        {stats.archetype.tagline}
      </p>
      <p className="mt-6 border-l-2 border-[color:var(--star-3)] pl-3 text-sm text-night-muted" style={rise(p, 0.55)}>
        {stats.archetype.evidence}
      </p>
    </Frame>
  );
}

export function CardSummary({ stats, className }: { stats: WrappedStats; className?: string }) {
  const rows: Array<[string, string]> = [
    ["Contributions", stats.total.toLocaleString("en-US")],
    ["Longest streak", stats.longestStreak ? pluralize(stats.longestStreak.length, "day") : "—"],
    ["Top language", stats.languages[0]?.name ?? "—"],
    ["New projects", stats.newProjects.length.toLocaleString("en-US")],
  ];
  return (
    <dl className={cn("grid grid-cols-2 gap-x-5 gap-y-4", className)}>
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt className="font-mono text-[10px] uppercase tracking-[0.18em] text-night-muted">{label}</dt>
          <dd className="mt-1 truncate font-editorial text-3xl leading-none text-night-foreground">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Card({ stats, p, actions }: SlideProps & { actions?: React.ReactNode }) {
  return (
    <Frame p={p}>
      <div className="rounded-3xl border border-night-border bg-night/80 p-6 shadow-[0_0_80px_-30px_var(--star-1)]" style={rise(p, 0.02, 0.18)} data-testid="wrapped-card">
        <div className="flex items-center gap-3">
          <img src={stats.avatarUrl} alt="" width={44} height={44} className="size-11 rounded-full border border-night-border" />
          <div className="min-w-0">
            <p className="truncate font-medium text-night-foreground">{stats.name}</p>
            <p className="font-mono text-xs text-night-muted">{stats.from && stats.to ? formatRange(stats.from, stats.to) : `@${stats.username}`}</p>
          </div>
          <div className="ml-auto text-right">
            <p className="font-editorial text-4xl leading-none text-[color:var(--star-1)]">{stats.score}</p>
            <p className="font-mono text-[10px] text-night-muted">/ 100</p>
          </div>
        </div>
        <p className="mt-6 font-editorial text-[2.4rem] italic leading-none text-[color:var(--star-3)]">{stats.archetype.title}</p>
        {stats.from && <Heatmap days={stats.days} from={stats.from} className="mt-5 h-auto w-full" />}
        <div className="mt-6">
          <CardSummary stats={stats} />
        </div>
        <p className="mt-6 font-mono text-[10px] uppercase tracking-[0.2em] text-night-muted">DevPulse · Year in code</p>
      </div>
      {actions && (
        <div className="mt-6" style={rise(p, 0.2)}>
          {actions}
        </div>
      )}
    </Frame>
  );
}

export function Slide({ id, stats, p, cardActions }: { id: SlideId; stats: WrappedStats; p: number; cardActions?: React.ReactNode }) {
  switch (id) {
    case "intro":
      return <Intro stats={stats} p={p} />;
    case "total":
      return <Total stats={stats} p={p} />;
    case "streak":
      return <Streak stats={stats} p={p} />;
    case "rhythm":
      return <Rhythm stats={stats} p={p} />;
    case "peak":
      return <Peak stats={stats} p={p} />;
    case "languages":
      return <Languages stats={stats} p={p} />;
    case "new-projects":
      return <NewProjects stats={stats} p={p} />;
    case "project":
      return <Project stats={stats} p={p} />;
    case "archetype":
      return <Archetype stats={stats} p={p} />;
    case "card":
      return <Card stats={stats} p={p} actions={cardActions} />;
  }
}
