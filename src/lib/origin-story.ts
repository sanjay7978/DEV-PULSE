import { devCard } from "@/lib/dev-card";
import { parseClaim } from "@/lib/proof";
import type { AnalysisResult } from "@/lib/schemas";
import { ownOriginals } from "@/lib/own-projects";
import { formatDay, pluralize, wrappedStats } from "@/lib/wrapped";

/**
 * Origin story: the developer's journey as dated chapters. Pure and
 * deterministic: "today" is the report's own `analyzedAt`, never the clock.
 * Only original repos the developer mostly wrote count, and only
 * technologies proven in code, so forks and README mentions never become
 * milestones. Dates are repository creation dates of the inspected repos.
 */

export const CHAPTER_KINDS = ["origin", "first-tech", "first-tests", "first-ci", "biggest", "streak", "peak-month", "today", "empty"] as const;
export type ChapterKind = (typeof CHAPTER_KINDS)[number];
/** Technologies that first appear in the same project share one chapter, up to this many. */
export const MAX_TECH_PER_CHAPTER = 4;

export interface Chapter {
  id: string;
  /** ISO date (YYYY-MM-DD). */
  date: string;
  kind: ChapterKind;
  title: string;
  body: string;
  repos: string[];
  technologies: string[];
  /** A "show me the code" target on the report, when one applies. */
  proof: { repo: string; claim: string } | null;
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

export function originStory(report: StoryReport): OriginStory {
  const username = report.profile.username;
  const name = report.profile.name ?? username;
  const analyzed = day(report.meta.analyzedAt);
  const strong = new Set(report.technologies.filter((technology) => technology.strength === "strong" && technology.category !== "language").map((technology) => technology.name));
  const languages = new Map(report.repositories.map((repo) => [repo.name, repo.language]));

  // Own originals, oldest first; the profile README repo (named after the user) isn't a project.
  const projects = ownOriginals(report)
    .filter((project) => project.name.toLowerCase() !== username.toLowerCase())
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.name.localeCompare(b.name));

  const chapters: Chapter[] = [];
  const card = devCard(report);
  const proven = new Set(projects.flatMap((project) => project.technologies.filter((technology) => strong.has(technology))));
  const today = { date: analyzed, score: report.score, rarity: card.rarity.label, projects: projects.length, technologies: proven.size };

  if (projects.length === 0) {
    chapters.push({
      id: "empty",
      date: analyzed,
      kind: "empty",
      title: "The story hasn't started yet",
      body: "No original projects that are mostly this developer's own work were found among the inspected repositories. The first one starts the story.",
      repos: [],
      technologies: [],
      proof: null,
    });
  } else {
    const first = projects[0];
    const language = languages.get(first.name);
    chapters.push({
      id: `origin-${first.name}`,
      date: day(first.createdAt),
      kind: "origin",
      title: `It started with ${first.name}`,
      body: `The first original project${language ? `, written in ${language}` : ""}${first.commits ? `: ${pluralize(first.commits, "commit")}` : ""}.`,
      repos: [first.name],
      technologies: first.technologies.filter((technology) => strong.has(technology)).sort(),
      proof: null,
    });

    // The first own project to use each proven technology.
    const seen = new Set<string>();
    for (const project of projects) {
      const fresh = project.technologies.filter((technology) => strong.has(technology) && !seen.has(technology)).sort();
      fresh.forEach((technology) => seen.add(technology));
      for (let index = 0; index < fresh.length; index += MAX_TECH_PER_CHAPTER) {
        const group = fresh.slice(index, index + MAX_TECH_PER_CHAPTER);
        const claim = parseClaim(`tech:${group[0]}`);
        chapters.push({
          id: `tech-${project.name}-${index}`,
          date: day(project.createdAt),
          kind: "first-tech",
          title: `First ${listNames(group)}`,
          body: `${group.length === 1 ? `${group[0]} shows up` : "They show up"} for the first time in ${project.name}, in its dependencies and config, not just the README.`,
          repos: [project.name],
          technologies: group,
          proof: claim ? { repo: project.name, claim: `tech:${group[0]}` } : null,
        });
      }
    }

    const firstTests = projects.find((project) => project.practices.tests);
    if (firstTests) {
      chapters.push({
        id: `tests-${firstTests.name}`,
        date: day(firstTests.createdAt),
        kind: "first-tests",
        title: "The first automated tests",
        body: `${firstTests.name} is the first project with a test suite.`,
        repos: [firstTests.name],
        technologies: [],
        proof: { repo: firstTests.name, claim: "tests" },
      });
    }
    const firstCi = projects.find((project) => project.practices.ci);
    if (firstCi) {
      chapters.push({
        id: `ci-${firstCi.name}`,
        date: day(firstCi.createdAt),
        kind: "first-ci",
        title: "Continuous integration arrives",
        body: `${firstCi.name} is the first project that runs its checks automatically on every push.`,
        repos: [firstCi.name],
        technologies: [],
        proof: { repo: firstCi.name, claim: "ci" },
      });
    }

    const biggest = [...projects].sort((a, b) => (b.commits ?? 0) - (a.commits ?? 0) || a.name.localeCompare(b.name))[0];
    if (biggest.commits && biggest.commits > 0 && projects.length > 1) {
      chapters.push({
        id: `biggest-${biggest.name}`,
        date: day(biggest.createdAt),
        kind: "biggest",
        title: `The biggest build: ${biggest.name}`,
        body: `${pluralize(biggest.commits, "commit")}, more than any other original project.`,
        repos: [biggest.name],
        technologies: biggest.technologies.filter((technology) => strong.has(technology)).sort(),
        proof: null,
      });
    }
  }

  const year = wrappedStats(report);
  if (year.longestStreak && year.longestStreak.length >= 3) {
    chapters.push({
      id: "streak",
      date: year.longestStreak.start,
      kind: "streak",
      title: `${article(year.longestStreak.length)} ${year.longestStreak.length}-day streak`,
      body: `Contributions every day from ${formatDay(year.longestStreak.start)} to ${formatDay(year.longestStreak.end)}, the longest run in the last year.`,
      repos: [],
      technologies: [],
      proof: null,
    });
  }
  if (year.busiestMonth !== null) {
    const month = year.months[year.busiestMonth];
    if (month && month.total > 0) {
      chapters.push({
        id: "peak-month",
        date: `${month.key}-01`,
        kind: "peak-month",
        title: `${month.name} was the busiest month`,
        body: `${pluralize(month.total, "contribution")} in ${month.name}, the peak of the last year.`,
        repos: [],
        technologies: [],
        proof: null,
      });
    }
  }

  const order = (kind: ChapterKind) => CHAPTER_KINDS.indexOf(kind);
  chapters.sort((a, b) => a.date.localeCompare(b.date) || order(a.kind) - order(b.kind) || a.id.localeCompare(b.id));

  // Today always closes the story, even if a repo's creation date is later than the analysis.
  chapters.push({
    id: "today",
    date: [analyzed, ...chapters.map((chapter) => chapter.date)].sort().at(-1)!,
    kind: "today",
    title: "Where it stands today",
    body: `Score ${today.score}/100 (${today.rarity}): ${pluralize(today.projects, "original project")} and ${pluralize(today.technologies, "technology", "technologies")} proven in code.`,
    repos: [],
    technologies: [],
    proof: null,
  });

  // Eras: one per year with projects; new technologies come from the first-tech chapters.
  const eraMap = new Map<number, Era>();
  for (const project of projects) {
    const key = Number(project.createdAt.slice(0, 4));
    const era = eraMap.get(key) ?? { year: key, projects: 0, commits: 0, newTechnologies: [] };
    era.projects += 1;
    era.commits += project.commits ?? 0;
    eraMap.set(key, era);
  }
  for (const chapter of chapters) {
    if (chapter.kind !== "first-tech") continue;
    eraMap.get(Number(chapter.date.slice(0, 4)))?.newTechnologies.push(...chapter.technologies);
  }
  const eras = [...eraMap.values()].sort((a, b) => a.year - b.year);

  const span = projects.length > 0 ? { from: day(projects[0].createdAt), to: analyzed, label: spanLabel(projects[0].createdAt, analyzed) } : null;
  return { username, name, span, eras, chapters, today };
}

/** The page's words. Projects from a single year shouldn't promise "years" that look missing. */
export function storyWords(story: Pick<OriginStory, "name" | "eras">): { title: string; timeline: string } {
  return story.eras.length > 1 ? { title: `${story.name}'s years in code`, timeline: "Every year" } : { title: `${story.name}'s year in code`, timeline: "How it started" };
}

/** The year a chapter belongs to, for the year rail. */
export const chapterYear = (chapter: Pick<Chapter, "date">) => Number(chapter.date.slice(0, 4));
