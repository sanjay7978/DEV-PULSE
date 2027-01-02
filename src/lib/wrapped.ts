import { topProgrammingLanguages } from "@/lib/languages";
import { ownOriginals } from "@/lib/own-projects";
import type { AnalysisResult } from "@/lib/schemas";

/**
 * The last 12 months of Year in code: a developer's last year on GitHub as a short story.
 * Pure and deterministic. Everything comes from the stored report (the
 * contribution calendar, inspected projects and language share), and dates
 * are anchored to the calendar's last day, never the clock.
 */

/** The story covers the last 365 days of the calendar, the same window the score's consistency signal uses. */
export const WRAPPED_DAYS = 365;
export const MIN_STREAK_SLIDE = 3;
export const MARATHON_STREAK = 14;

const DAY_MS = 86_400_000;
export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;

export type WrappedReport = Pick<AnalysisResult, "profile" | "score" | "activity" | "projects" | "languageShare" | "technologies">;

export interface Streak {
  length: number;
  start: string;
  end: string;
}

export interface WrappedProject {
  name: string;
  url: string;
  description: string | null;
  technologies: string[];
  createdAt: string;
  commits: number | null;
}

export type ArchetypeId = "quiet" | "marathoner" | "weekend-warrior" | "sprinter" | "craftsperson" | "polyglot" | "steady-builder";

export interface Archetype {
  id: ArchetypeId;
  title: string;
  tagline: string;
  /** Why: one sentence of numbers from the data. */
  evidence: string;
}

export interface WrappedStats {
  username: string;
  name: string;
  avatarUrl: string;
  score: number;
  /** Null when the report has no contribution calendar. */
  from: string | null;
  to: string | null;
  /** One count per day in the window, oldest first. */
  days: number[];
  total: number;
  activeDays: number;
  longestStreak: Streak | null;
  /** Days in a row with contributions, ending on the calendar's last day (or the day before it). */
  currentStreak: number;
  /** Contributions per weekday, Monday first. */
  weekdays: number[];
  busiestWeekday: number | null;
  /** Share of contributions on Saturdays and Sundays, 0–1. */
  weekendShare: number;
  months: Array<{ key: string; label: string; name: string; total: number }>;
  busiestMonth: number | null;
  bestDay: { date: string; count: number } | null;
  /** Share of the year's contributions made on its busiest 10% of active days, 0–1. */
  burstShare: number;
  burstDays: number;
  languages: Array<{ name: string; share: number }>;
  newProjects: WrappedProject[];
  projectOfYear: WrappedProject | null;
  practices: { withPractices: number; projects: number };
  archetype: Archetype;
}

function dayNumber(date: string): number {
  return Math.round(Date.parse(`${date}T00:00:00Z`) / DAY_MS);
}

export function isoDate(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

/** "Mar 14" (or "Mar 14, 2026" with the year), in UTC so the server and every browser agree. */
export function formatDay(date: string, withYear = false): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: withYear ? "numeric" : undefined, timeZone: "UTC" });
}

/** "Oct 2025 – Oct 2026". */
export function formatRange(from: string, to: string): string {
  const month = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
  return `${month(from)} – ${month(to)}`;
}

/** Monday = 0 … Sunday = 6. */
export function weekdayIndex(date: string): number {
  return (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
}

export function pluralize(count: number, word: string, plural = `${word}s`): string {
  return `${count.toLocaleString("en-US")} ${count === 1 ? word : plural}`;
}

/** The longest run of days with contributions; ties go to the most recent run. */
export function longestStreak(days: number[], from: string): Streak | null {
  const start = dayNumber(from);
  let best: { length: number; end: number } | null = null;
  let run = 0;
  days.forEach((count, index) => {
    run = count > 0 ? run + 1 : 0;
    if (run > 0 && (!best || run >= best.length)) best = { length: run, end: index };
  });
  if (!best) return null;
  const { length, end } = best as { length: number; end: number };
  return { length, start: isoDate(start + end - length + 1), end: isoDate(start + end) };
}

/** The run still going at the end of the calendar; today's empty day doesn't break it yet. */
export function currentStreak(days: number[]): number {
  let index = days.length - 1;
  if (index >= 0 && days[index] === 0) index -= 1;
  let run = 0;
  while (index >= 0 && days[index] > 0) {
    run += 1;
    index -= 1;
  }
  return run;
}

function firstMax(values: number[]): number | null {
  let best: number | null = null;
  values.forEach((value, index) => {
    if (value > 0 && (best === null || value > values[best])) best = index;
  });
  return best;
}

function toProject(project: AnalysisResult["projects"][number]): WrappedProject {
  return {
    name: project.name,
    url: project.url,
    description: project.description,
    technologies: project.technologies,
    createdAt: project.createdAt,
    commits: project.commits,
  };
}

export function chooseArchetype(stats: Omit<WrappedStats, "archetype">): Archetype {
  const { longestStreak: streak, weekendShare, total, burstShare, burstDays, activeDays, practices, languages } = stats;
  if (total === 0) {
    return {
      id: "quiet",
      title: "The Quiet Year",
      tagline: "Not everything ships in public.",
      evidence: stats.from
        ? "No public contributions in this window. Private work doesn't show on GitHub's calendar."
        : "GitHub didn't return a contribution calendar for this profile.",
    };
  }
  if (streak && streak.length >= MARATHON_STREAK) {
    return {
      id: "marathoner",
      title: "The Marathoner",
      tagline: "You show up, day after day.",
      evidence: `A ${streak.length}-day streak, ${formatDay(streak.start)} – ${formatDay(streak.end)}.`,
    };
  }
  if (total >= 20 && activeDays >= 5 && weekendShare > 0.4) {
    return {
      id: "weekend-warrior",
      title: "The Weekend Warrior",
      tagline: "Weekdays are for life. Weekends are for shipping.",
      evidence: `${Math.round(weekendShare * 100)}% of your contributions landed on a Saturday or Sunday.`,
    };
  }
  if (activeDays >= 5 && burstShare > 0.5) {
    return {
      id: "sprinter",
      title: "The Sprinter",
      tagline: "Quiet, then all at once.",
      evidence: `Your ${pluralize(burstDays, "busiest day")} hold ${Math.round(burstShare * 100)}% of the year's contributions.`,
    };
  }
  if (practices.projects >= 2 && practices.withPractices * 2 >= practices.projects) {
    return {
      id: "craftsperson",
      title: "The Craftsperson",
      tagline: "Tested, automated, done properly.",
      evidence: `${practices.withPractices} of your ${practices.projects} projects ${practices.withPractices === 1 ? "has" : "have"} tests or CI.`,
    };
  }
  if (languages.length >= 4) {
    return {
      id: "polyglot",
      title: "The Polyglot",
      tagline: "Right tool, every time.",
      evidence: `You wrote code in ${pluralize(languages.length, "programming language")}.`,
    };
  }
  return {
    id: "steady-builder",
    title: "The Steady Builder",
    tagline: "Brick by brick.",
    evidence: `${pluralize(activeDays, "active day")} across ${pluralize(stats.months.filter((month) => month.total > 0).length, "month")}.`,
  };
}

export function wrappedStats(report: WrappedReport): WrappedStats {
  const calendar = report.activity;
  const days = calendar ? calendar.days.slice(-WRAPPED_DAYS) : [];
  const to = calendar && days.length > 0 ? calendar.to : null;
  const from = to ? isoDate(dayNumber(to) - days.length + 1) : null;
  const dateAt = (index: number) => isoDate(dayNumber(from as string) + index);

  const total = days.reduce((sum, count) => sum + count, 0);
  const activeDays = days.filter((count) => count > 0).length;

  const weekdays = [0, 0, 0, 0, 0, 0, 0];
  const monthTotals = new Map<string, number>();
  let bestDay: WrappedStats["bestDay"] = null;
  days.forEach((count, index) => {
    const date = dateAt(index);
    weekdays[weekdayIndex(date)] += count;
    const month = date.slice(0, 7);
    monthTotals.set(month, (monthTotals.get(month) ?? 0) + count);
    if (count > 0 && (!bestDay || count > bestDay.count)) bestDay = { date, count };
  });
  const months = [...monthTotals].map(([key, value]) => ({
    key,
    label: new Date(`${key}-01T00:00:00Z`).toLocaleDateString("en-US", { month: "short", timeZone: "UTC" }),
    name: new Date(`${key}-01T00:00:00Z`).toLocaleDateString("en-US", { month: "long", timeZone: "UTC" }),
    total: value,
  }));

  const burstDays = Math.max(1, Math.ceil(activeDays / 10));
  const burstTotal = [...days].sort((a, b) => b - a).slice(0, burstDays).reduce((sum, count) => sum + count, 0);

  const programming = topProgrammingLanguages(report, 8);
  const shareTotal = programming.reduce((sum, name) => sum + (report.languageShare[name] ?? 0), 0);
  const languages = programming
    .map((name) => ({ name, share: shareTotal > 0 ? (report.languageShare[name] ?? 0) / shareTotal : 0 }))
    .filter((language) => language.share >= 0.01)
    .slice(0, 5);

  const inWindow = (date: string | null) => from !== null && to !== null && date !== null && date.slice(0, 10) >= from && date.slice(0, 10) <= to;
  // The profile README repo (named after the user) isn't a project.
  const profileRepo = report.profile.username.toLowerCase();
  const counted = report.projects.filter(
    (project) => project.classification !== "fork" && project.classification !== "empty" && project.name.toLowerCase() !== profileRepo,
  );
  // The same rule as the timeline below it: original, and mostly their own work.
  const newProjects = ownOriginals({ projects: counted })
    .filter((project) => inWindow(project.createdAt))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.name.localeCompare(b.name))
    .map(toProject);
  // Pushed during the window (or since: a later push still means it was worked on).
  const active = counted.filter((project) => from !== null && project.pushedAt !== null && project.pushedAt.slice(0, 10) >= from);
  const originals = active.filter((project) => project.classification === "original");
  // Projects arrive in the engine's evidence order, so a stable sort keeps it as the tiebreak.
  const projectOfYear = [...(originals.length > 0 ? originals : active)].sort((a, b) => (b.commits ?? 0) - (a.commits ?? 0))[0];
  const originalProjects = counted.filter((project) => project.classification === "original");

  const base: Omit<WrappedStats, "archetype"> = {
    username: report.profile.username,
    name: report.profile.name ?? report.profile.username,
    avatarUrl: report.profile.avatarUrl,
    score: report.score,
    from,
    to,
    days,
    total,
    activeDays,
    longestStreak: from ? longestStreak(days, from) : null,
    currentStreak: currentStreak(days),
    weekdays,
    busiestWeekday: firstMax(weekdays),
    weekendShare: total > 0 ? (weekdays[5] + weekdays[6]) / total : 0,
    months,
    busiestMonth: firstMax(months.map((month) => month.total)),
    bestDay,
    burstShare: total > 0 ? burstTotal / total : 0,
    burstDays,
    languages,
    newProjects,
    projectOfYear: projectOfYear ? toProject(projectOfYear) : null,
    practices: {
      withPractices: originalProjects.filter((project) => project.practices.tests || project.practices.ci).length,
      projects: originalProjects.length,
    },
  };
  return { ...base, archetype: chooseArchetype(base) };
}

export type SlideId = "intro" | "total" | "streak" | "rhythm" | "peak" | "languages" | "new-projects" | "project" | "archetype" | "card";

/** The slides worth showing, in order: a quiet year skips the slides it has nothing to say on. */
export function pickSlides(stats: WrappedStats): SlideId[] {
  const slides: SlideId[] = ["intro"];
  if (stats.total > 0) slides.push("total");
  if (stats.longestStreak && stats.longestStreak.length >= MIN_STREAK_SLIDE) slides.push("streak");
  if (stats.activeDays >= 7 && stats.busiestWeekday !== null) slides.push("rhythm");
  if (stats.activeDays >= 5 && stats.bestDay && stats.busiestMonth !== null) slides.push("peak");
  if (stats.languages.length > 0) slides.push("languages");
  if (stats.newProjects.length > 0) slides.push("new-projects");
  if (stats.projectOfYear) slides.push("project");
  slides.push("archetype", "card");
  return slides;
}

/** One line per slide for screen readers and the no-JS poster. */
export function slideSummary(id: SlideId, stats: WrappedStats): string {
  switch (id) {
    case "intro":
      return `${stats.name}'s year in code${stats.from && stats.to ? `, ${formatRange(stats.from, stats.to)}` : ""}.`;
    case "total":
      return `${pluralize(stats.total, "contribution")} on ${pluralize(stats.activeDays, "day")}.`;
    case "streak":
      return stats.longestStreak
        ? `Longest streak: ${pluralize(stats.longestStreak.length, "day")} in a row, ${formatDay(stats.longestStreak.start)} – ${formatDay(stats.longestStreak.end)}.`
        : "";
    case "rhythm":
      return stats.busiestWeekday !== null ? `Your busiest day of the week is ${WEEKDAYS[stats.busiestWeekday]}.` : "";
    case "peak":
      return stats.bestDay && stats.busiestMonth !== null
        ? `Your biggest month was ${stats.months[stats.busiestMonth].name}, and your biggest day was ${formatDay(stats.bestDay.date, true)} with ${pluralize(stats.bestDay.count, "contribution")}.`
        : "";
    case "languages":
      return `Top languages: ${stats.languages.map((language) => `${language.name} ${Math.round(language.share * 100)}%`).join(", ")}.`;
    case "new-projects":
      return `${pluralize(stats.newProjects.length, "new project")}: ${stats.newProjects.map((project) => project.name).join(", ")}.`;
    case "project":
      return stats.projectOfYear ? `Project of the year: ${stats.projectOfYear.name}.` : "";
    case "archetype":
      return `${stats.archetype.title}. ${stats.archetype.evidence}`;
    case "card":
      return `Score ${stats.score} out of 100.`;
  }
}

/** Window event that plays the slides on the Year in code page. */
export const OPEN_WRAPPED_EVENT = "devpulse:open-wrapped";

export function openWrapped(): void {
  window.dispatchEvent(new Event(OPEN_WRAPPED_EVENT));
}
