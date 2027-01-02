import { devCard } from "@/lib/dev-card";
import { milestoneKeys, type MilestoneEvent, type MilestoneKey, type Milestones, storyProjects } from "@/lib/milestones";
import { allowedClaim, parseClaim } from "@/lib/proof";
import type { AnalysisResult } from "@/lib/schemas";
import { formatDay, pluralize, wrappedStats } from "@/lib/wrapped";

/**
 * Origin story: the developer's journey as dated chapters. Pure and
 * deterministic: "today" is the report's own `analyzedAt`, never the clock,
 * and milestone dates are passed in (src/services/milestones.ts reads them
 * from commit history). Only original repos the developer mostly wrote count,
 * and only technologies proven in code, so forks and README mentions never
 * become milestones.
 *
 * A project's creation date only ever says when the project started. A
 * milestone without a known commit says which project it is in and when that
 * started, and "first" is claimed only when every project that could have
 * been earlier has a known date.
 */

export const CHAPTER_KINDS = ["origin", "first-tech", "first-tests", "first-ci", "biggest", "streak", "peak-month", "today", "empty"] as const;
export type ChapterKind = (typeof CHAPTER_KINDS)[number];
/** Technologies that arrived in the same project on the same day share one chapter, up to this many. */
export const MAX_TECH_PER_CHAPTER = 4;

export interface Chapter {
  id: string;
  /** ISO date (YYYY-MM-DD) the chapter is placed at; `dateKind` says what it means. */
  date: string;
  /** "day": it happened then. "month": only the month is meant. "started": the project started then. "undated": in a project that started then, exact day unknown. */
  dateKind: "day" | "month" | "started" | "undated";
  kind: ChapterKind;
  title: string;
  body: string;
  repos: string[];
  technologies: string[];
  /** A "show me the code" target on the report, when one applies. */
  proof: { repo: string; claim: string } | null;
  /** The commit it happened in, when known. */
  commit: string | null;
}

export interface Era {
  year: number;
  projects: number;
  commits: number;
  newTechnologies: string[];
}

export interface OriginStory {
  username: string;
  name: string;
  /** Null when there are no own projects. */
  span: { from: string; to: string; label: string } | null;
  eras: Era[];
  chapters: Chapter[];
  today: { date: string; score: number; rarity: string; projects: number; technologies: number };
}

export type StoryReport = AnalysisResult;

const day = (iso: string) => iso.slice(0, 10);

/** "2 years, 3 months", "5 months", "less than a month". */
export function spanLabel(from: string, to: string): string {
  const a = new Date(`${day(from)}T00:00:00Z`);
  const b = new Date(`${day(to)}T00:00:00Z`);
  let months = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth());
  if (b.getUTCDate() < a.getUTCDate()) months -= 1;
  months = Math.max(0, months);
  const years = Math.floor(months / 12);
  const rest = months % 12;
  if (years === 0 && rest === 0) return "less than a month";
  return [years ? pluralize(years, "year") : null, rest ? pluralize(rest, "month") : null].filter(Boolean).join(", ");
}

/** "a" or "an" before a number word: an 8, an 11, an 18, an 80…. */
export function article(count: number): "A" | "An" {
  const digits = String(Math.abs(Math.trunc(count)));
  // "eight…", "eighty…", or eleven/eighteen as the leading group (11, 18, 11 000, 18 500…).
  return digits.startsWith("8") || (digits.length % 3 === 2 && /^1[18]/.test(digits)) ? "An" : "A";
}

const listNames = (names: string[]) => (names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

type Project = AnalysisResult["projects"][number];

/** One milestone across all projects: where it happened first, as far as commit history says. */
interface FirstTime {
  project: Project;
  /** Null when no project's date is known; `project` is then the one that started first. */
  event: MilestoneEvent | null;
  /** True only when every project that has it has a known date. */
  first: boolean;
}

export function originStory(report: StoryReport, milestones: Milestones = {}): OriginStory {
  const username = report.profile.username;
  const name = report.profile.name ?? username;
  const analyzed = day(report.meta.analyzedAt);
  const strong = new Set(report.technologies.filter((technology) => technology.strength === "strong" && technology.category !== "language").map((technology) => technology.name));
  const languages = new Map(report.repositories.map((repo) => [repo.name, repo.language]));

  // The author's calendar day can be one ahead of the analysis in UTC; anything later isn't in this report.
  const latest = new Date(Date.parse(`${analyzed}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  const eventOf = (project: Project, key: MilestoneKey): MilestoneEvent | null => {
    const event = milestones[project.name]?.[key];
    return event && event.date <= latest ? event : null;
  };
  // Code can be older than its GitHub repo, so a project started at its creation or its earliest known commit.
  const own = storyProjects(report);
  const keys = new Map(own.map((project) => [project.name, milestoneKeys(project, report.technologies)]));
  const starts = new Map(own.map((project) => [project.name, [day(project.createdAt), ...keys.get(project.name)!.flatMap((key) => eventOf(project, key)?.date ?? [])].sort()[0]]));
  const startOf = (project: Project) => starts.get(project.name)!;
  const projects = own.sort((a, b) => startOf(a).localeCompare(startOf(b)) || a.createdAt.localeCompare(b.createdAt) || a.name.localeCompare(b.name));

  const firstTime = (key: MilestoneKey): FirstTime | null => {
    const candidates = projects.filter((project) => keys.get(project.name)!.includes(key)).map((project) => ({ project, event: eventOf(project, key) }));
    if (candidates.length === 0) return null;
    const dated = candidates.flatMap(({ project, event }) => (event ? [{ project, event }] : [])).sort((a, b) => a.event.date.localeCompare(b.event.date));
    return dated.length > 0 ? { ...dated[0], first: dated.length === candidates.length } : { ...candidates[0], first: false };
  };
  const proofFor = (project: Project, claim: string) => {
    const parsed = parseClaim(claim);
    return parsed && allowedClaim(report, project.name, parsed) ? { repo: project.name, claim } : null;
  };
  /** Where a milestone goes on the timeline, and what its date may claim. */
  const placed = ({ project, event }: FirstTime) => ({
    date: event?.date ?? startOf(project),
    dateKind: event ? ("day" as const) : ("undated" as const),
    repos: [project.name],
    commit: event?.commit ?? null,
  });
  const UNDATED = "The day it arrived couldn't be read from the commit history.";

  const chapters: Chapter[] = [];
  const card = devCard(report);
  const proven = new Set(projects.flatMap((project) => project.technologies.filter((technology) => strong.has(technology))));
  const today = { date: analyzed, score: report.score, rarity: card.rarity.label, projects: projects.length, technologies: proven.size };

  if (projects.length === 0) {
    chapters.push({
      id: "empty",
      date: analyzed,
      dateKind: "day",
      kind: "empty",
      title: "The story hasn't started yet",
      body: "No original projects that are mostly this developer's own work were found among the inspected repositories. The first one starts the story.",
      repos: [],
      technologies: [],
      proof: null,
      commit: null,
    });
  } else {
    const first = projects[0];
    const language = languages.get(first.name);
    chapters.push({
      id: `origin-${first.name}`,
      date: startOf(first),
      dateKind: "started",
      kind: "origin",
      title: `It started with ${first.name}`,
      body: `The first original project${language ? `, written in ${language}` : ""}${first.commits ? `: ${pluralize(first.commits, "commit")}` : ""}.`,
      repos: [first.name],
      // Only what was there from day one; the rest arrived later.
      technologies: first.technologies.filter((technology) => strong.has(technology) && eventOf(first, `tech:${technology}`)?.date === startOf(first)).sort(),
      proof: null,
      commit: null,
    });

    // The first time each proven technology shows up. Ones that arrived in the same project on the same day share a chapter.
    const groups = new Map<string, { at: FirstTime; technologies: string[] }>();
    for (const technology of [...proven].filter((item) => item !== "GitHub Actions").sort()) {
      const at = firstTime(`tech:${technology}`)!;
      const id = `tech-${at.project.name}-${at.event ? `${at.event.date}${at.first ? "" : "-known"}` : technology}`;
      const group = groups.get(id) ?? { at, technologies: [] };
      group.technologies.push(technology);
      groups.set(id, group);
    }
    for (const [id, { at, technologies }] of groups) {
      for (let index = 0; index < technologies.length; index += MAX_TECH_PER_CHAPTER) {
        const group = technologies.slice(index, index + MAX_TECH_PER_CHAPTER);
        const names = listNames(group);
        const verb = group.length === 1 ? "shows" : "show";
        const repo = at.project.name;
        // A commit date belongs to one commit, so the group only names it when there is just one.
        const commits = new Set(group.map((technology) => eventOf(at.project, `tech:${technology}`)?.commit));
        chapters.push({
          ...placed(at),
          id: `${id}-${index}`,
          kind: "first-tech",
          title: at.first ? `First ${names}` : `${names} in ${repo}`,
          body: at.first
            ? `${group.length === 1 ? names : "They"} ${verb} up for the first time in ${repo}, in its dependencies and config, not just the README.`
            : at.event
              ? `The earliest date the commit history confirms. Another project also uses ${group.length === 1 ? "it" : "them"}, and its date couldn't be read.`
              : `${names} is in ${repo}'s code. ${UNDATED}`,
          technologies: group,
          proof: proofFor(at.project, `tech:${group[0]}`),
          commit: commits.size === 1 ? ([...commits][0] ?? null) : null,
        });
      }
    }

    const tests = firstTime("tests");
    if (tests) {
      const repo = tests.project.name;
      chapters.push({
        ...placed(tests),
        id: `tests-${repo}`,
        kind: "first-tests",
        title: tests.first ? "The first automated tests" : `Automated tests in ${repo}`,
        body: tests.first ? `${repo} gets its first test files. No project counted here had tests earlier.` : tests.event ? "The earliest test files the commit history confirms. Another project has tests too, and their date couldn't be read." : `${repo} has a test suite. ${UNDATED}`,
        technologies: [],
        proof: proofFor(tests.project, "tests"),
      });
    }
    const ci = firstTime("ci");
    if (ci) {
      const repo = ci.project.name;
      chapters.push({
        ...placed(ci),
        id: `ci-${repo}`,
        kind: "first-ci",
        title: ci.first ? "First GitHub Actions workflow" : `GitHub Actions in ${repo}`,
        body: ci.first ? `${repo} gets a GitHub Actions workflow. No project counted here had one earlier.` : ci.event ? "The earliest workflow the commit history confirms. Another project has one too, and its date couldn't be read." : `${repo} has a GitHub Actions workflow. ${UNDATED}`,
        technologies: proven.has("GitHub Actions") ? ["GitHub Actions"] : [],
        proof: proofFor(ci.project, "ci"),
      });
    }

    const biggest = [...projects].sort((a, b) => (b.commits ?? 0) - (a.commits ?? 0) || a.name.localeCompare(b.name))[0];
    if (biggest.commits && biggest.commits > 0 && projects.length > 1) {
      chapters.push({
        id: `biggest-${biggest.name}`,
        date: startOf(biggest),
        dateKind: "started",
        kind: "biggest",
        title: `The biggest build: ${biggest.name}`,
        body: `${pluralize(biggest.commits, "commit")} so far, more than any other original project.`,
        repos: [biggest.name],
        technologies: biggest.technologies.filter((technology) => strong.has(technology)).sort(),
        proof: null,
        commit: null,
      });
    }
  }

  const year = wrappedStats(report);
  if (year.longestStreak && year.longestStreak.length >= 3) {
    chapters.push({
      id: "streak",
      date: year.longestStreak.start,
      dateKind: "day",
      kind: "streak",
      title: `${article(year.longestStreak.length)} ${year.longestStreak.length}-day streak`,
      body: `Contributions every day from ${formatDay(year.longestStreak.start)} to ${formatDay(year.longestStreak.end)}, the longest run in the last year.`,
      repos: [],
      technologies: [],
      proof: null,
      commit: null,
    });
  }
  if (year.busiestMonth !== null) {
    const month = year.months[year.busiestMonth];
    if (month && month.total > 0) {
      chapters.push({
        id: "peak-month",
        date: `${month.key}-01`,
        dateKind: "month",
        kind: "peak-month",
        title: `${month.name} was the busiest month`,
        body: `${pluralize(month.total, "contribution")} in ${month.name}, the peak of the last year.`,
        repos: [],
        technologies: [],
        proof: null,
        commit: null,
      });
    }
  }

  const order = (kind: ChapterKind) => CHAPTER_KINDS.indexOf(kind);
  chapters.sort((a, b) => a.date.localeCompare(b.date) || order(a.kind) - order(b.kind) || a.id.localeCompare(b.id));

  // Today always closes the story, even if a repo's creation date is later than the analysis.
  chapters.push({
    id: "today",
    date: [analyzed, ...chapters.map((chapter) => chapter.date)].sort().at(-1)!,
    dateKind: "day",
    kind: "today",
    title: "Where it stands today",
    body: `Score ${today.score}/100 (${today.rarity}): ${pluralize(today.projects, "original project")} and ${pluralize(today.technologies, "technology", "technologies")} proven in code.`,
    repos: [],
    technologies: [],
    proof: null,
    commit: null,
  });

  // Eras: projects count in the year they started, technologies in the year they arrived. Undated ones count in none.
  const eraMap = new Map<number, Era>();
  const eraOf = (date: string) => {
    const key = Number(date.slice(0, 4));
    const era = eraMap.get(key) ?? { year: key, projects: 0, commits: 0, newTechnologies: [] };
    eraMap.set(key, era);
    return era;
  };
  for (const project of projects) {
    const era = eraOf(startOf(project));
    era.projects += 1;
    era.commits += project.commits ?? 0;
  }
  for (const chapter of chapters) {
    if ((chapter.kind === "first-tech" || chapter.kind === "first-ci") && chapter.dateKind === "day" && chapter.technologies.length > 0) eraOf(chapter.date).newTechnologies.push(...chapter.technologies);
  }
  const eras = [...eraMap.values()].sort((a, b) => a.year - b.year);

  const span = projects.length > 0 ? { from: startOf(projects[0]), to: analyzed, label: spanLabel(startOf(projects[0]), analyzed) } : null;
  return { username, name, span, eras, chapters, today };
}

/** The page's words. Projects from a single year shouldn't promise "years" that look missing. */
export function storyWords(story: Pick<OriginStory, "name" | "eras">): { title: string; timeline: string } {
  return story.eras.filter((era) => era.projects > 0).length > 1 ? { title: `${story.name}'s years in code`, timeline: "Every year" } : { title: `${story.name}'s year in code`, timeline: "How it started" };
}

/** The year a chapter belongs to, for the year rail. */
export const chapterYear = (chapter: Pick<Chapter, "date">) => Number(chapter.date.slice(0, 4));

/** What a chapter's date says: the words before it, the date, and its machine-readable form. */
export function chapterDate(chapter: Pick<Chapter, "date" | "dateKind">): { prefix: string; label: string; dateTime: string } {
  if (chapter.dateKind === "month") {
    return { prefix: "", label: new Date(`${chapter.date}T00:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }), dateTime: chapter.date.slice(0, 7) };
  }
  const prefix = chapter.dateKind === "started" ? "Started " : chapter.dateKind === "undated" ? "In a project started " : "";
  return { prefix, label: formatDay(chapter.date, true), dateTime: chapter.date };
}
