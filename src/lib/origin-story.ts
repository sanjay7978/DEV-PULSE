import { devCard } from "@/lib/dev-card";
import { type CommitMoment, milestoneKeys, type MilestoneEvent, type MilestoneKey, type Milestones, storyProjects } from "@/lib/milestones";
import { OWN_SHARE, ownOriginals } from "@/lib/own-projects";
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

/** In the order chapters of one day are told. */
export const CHAPTER_KINDS = ["origin", "biggest", "first-tech", "first-tests", "first-ci", "quiet", "comeback", "streak", "peak-month", "today", "empty"] as const;
export type ChapterKind = (typeof CHAPTER_KINDS)[number];

/** How much room a chapter gets: one full-width scene, cards for real milestones, and short entries for the rhythm between them. */
export function chapterSize(kind: ChapterKind): "scene" | "card" | "line" {
  if (kind === "biggest") return "scene";
  return kind === "quiet" || kind === "comeback" || kind === "streak" || kind === "peak-month" ? "line" : "card";
}

/** Days without a contribution before a gap is part of the story. */
export const MIN_QUIET_DAYS = 14;
/** How far after a comeback its contributions are counted. */
const COMEBACK_DAYS = 30;
/** Technologies that arrived in the same project on the same day share one chapter, up to this many. */
export const MAX_TECH_PER_CHAPTER = 4;

/** The commit a chapter happened in. */
export interface ChapterCommit {
  oid: string;
  /** What it added, out of this chapter's milestones. */
  keys: MilestoneKey[];
  /** Its message and a few of its lines; null until they were read. */
  moment: CommitMoment | null;
}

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
  commit: ChapterCommit | null;
  /** The days it is about; null when its date isn't known. */
  covers: { from: string; to: string } | null;
  /** The biggest build's numbers, for its scene. */
  build: { commits: number; image: string | null } | null;
}

/** A project no chapter is about: one line on the timeline, on the day it started. */
export interface ProjectLine {
  name: string;
  date: string;
  commits: number | null;
  technologies: string[];
}

/** Why the story has fewer projects than the report has original repositories. The parts add up to `original`. */
export interface ProjectCount {
  counted: number;
  original: number;
  /** Not read in detail, so nothing about them could be checked. */
  notRead: number;
  /** Mostly someone else's commits. */
  shared: number;
  profileReadme: number;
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
  others: ProjectLine[];
  count: ProjectCount;
  today: { date: string; score: number; rarity: string; projects: number; technologies: number };
  /** The first and the latest project; null with fewer than two. */
  ends: { first: string; latest: string } | null;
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

/**
 * The longest run of days without a contribution once the story has started,
 * with contributions on both sides: a gap at the edge of the calendar could
 * be longer than it looks, and one that is still going has no comeback.
 */
function quietStretch(days: number[], from: string | null, storyStart: string): { start: string; end: string; back: string; length: number; after: number | null; sinceStart: boolean } | null {
  if (!from) return null;
  const at = (index: number) => new Date(Date.parse(`${from}T00:00:00Z`) + index * 86_400_000).toISOString().slice(0, 10);
  let best: { start: number; length: number } | null = null;
  let last = -1;
  days.forEach((count, index) => {
    if (count === 0) return;
    const length = index - last - 1;
    if (last >= 0 && length >= MIN_QUIET_DAYS && at(last) >= storyStart && length > (best?.length ?? 0)) best = { start: last + 1, length };
    last = index;
  });
  if (!best) return null;
  const { start, length } = best as { start: number; length: number };
  const back = start + length;
  const window = days.slice(back, back + COMEBACK_DAYS);
  return { start: at(start), end: at(back - 1), back: at(back), length, after: window.length === COMEBACK_DAYS ? window.reduce((sum, count) => sum + count, 0) : null, sinceStart: storyStart >= from };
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
  const commitOf = (event: MilestoneEvent, shown: MilestoneKey[]): ChapterCommit => ({ oid: event.commit, keys: shown, moment: event.moment ?? null });
  /** Where a milestone goes on the timeline, and what its date may claim. */
  const placed = ({ project, event }: FirstTime, key: MilestoneKey) => ({
    date: event?.date ?? startOf(project),
    dateKind: event ? ("day" as const) : ("undated" as const),
    repos: [project.name],
    commit: event ? commitOf(event, [key]) : null,
    build: null,
  });
  const UNDATED = "The day it arrived couldn't be read from the commit history.";

  const chapters: Array<Omit<Chapter, "covers">> = [];
  /** Chapters about more than their own day. */
  const stretches = new Map<string, string>();
  const plain = { repos: [] as string[], technologies: [] as string[], proof: null, commit: null, build: null };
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
      ...plain,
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
      build: null,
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
        const repo = at.project.name;
        // They arrived on one day but maybe not in one commit: show the commit that added the most of them, and say which.
        const arrivals = group.flatMap((technology) => { const event = eventOf(at.project, `tech:${technology}`); return event ? [{ key: `tech:${technology}`, event }] : []; });
        const together = arrivals.map(({ event }) => arrivals.filter((other) => other.event.commit === event.commit)).sort((a, b) => b.length - a.length)[0];
        chapters.push({
          ...placed(at, `tech:${group[0]}`),
          id: `${id}-${index}`,
          kind: "first-tech",
          // "Starts out with" needs the commit to be from the project's first day.
          title: !at.first ? `${names} in ${repo}` : at.event!.date === startOf(at.project) ? `${repo} starts out with ${names}` : `${names} ${group.length === 1 ? "joins" : "join"} ${repo}`,
          body: at.first
            ? `No project counted here used ${group.length === 1 ? "it" : "them"} earlier.`
            : at.event
              ? `The earliest date the commit history confirms. Another project also uses ${group.length === 1 ? "it" : "them"}, and its date couldn't be read.`
              : `${names} is in ${repo}'s code. ${UNDATED}`,
          technologies: group,
          proof: proofFor(at.project, `tech:${group[0]}`),
          commit: together ? commitOf(together[0].event, together.map(({ key }) => key)) : null,
        });
      }
    }

    const tests = firstTime("tests");
    if (tests) {
      const repo = tests.project.name;
      chapters.push({
        ...placed(tests, "tests"),
        id: `tests-${repo}`,
        kind: "first-tests",
        title: tests.first ? (tests.event!.date === startOf(tests.project) ? `${repo} has tests from day one` : `${repo} gets its first tests`) : `Automated tests in ${repo}`,
        body: tests.first ? "No project counted here had test files earlier." : tests.event ? "The earliest test files the commit history confirms. Another project has tests too, and their date couldn't be read." : `${repo} has a test suite. ${UNDATED}`,
        technologies: [],
        proof: proofFor(tests.project, "tests"),
      });
    }
    const ci = firstTime("ci");
    if (ci) {
      const repo = ci.project.name;
      chapters.push({
        ...placed(ci, "ci"),
        id: `ci-${repo}`,
        kind: "first-ci",
        title: ci.first ? (ci.event!.date === startOf(ci.project) ? `${repo} has a workflow from day one` : `${repo} gets its first workflow`) : `GitHub Actions in ${repo}`,
        body: ci.first ? "A GitHub Actions workflow. No project counted here had one earlier." : ci.event ? "The earliest workflow the commit history confirms. Another project has one too, and its date couldn't be read." : `${repo} has a GitHub Actions workflow. ${UNDATED}`,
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
        title: biggest === first ? `The first project became the biggest: ${biggest.name}` : `Then came the big one: ${biggest.name}`,
        body: `${pluralize(biggest.commits, "commit")} so far. No other project in this story has more.`,
        repos: [biggest.name],
        technologies: biggest.technologies.filter((technology) => strong.has(technology)).sort(),
        proof: null,
        commit: null,
        build: { commits: biggest.commits, image: biggest.image ?? null },
      });
    }
  }

  const year = wrappedStats(report);
  if (year.longestStreak && year.longestStreak.length >= 3) {
    stretches.set("streak", year.longestStreak.end);
    chapters.push({
      id: "streak",
      date: year.longestStreak.start,
      dateKind: "day",
      kind: "streak",
      title: `${year.longestStreak.length} days without a break`,
      body: `Contributions every day from ${formatDay(year.longestStreak.start)} to ${formatDay(year.longestStreak.end)}, the longest run of the last year.`,
      ...plain,
    });
  }
  if (year.busiestMonth !== null) {
    const month = year.months[year.busiestMonth];
    if (month && month.total > 0) {
      stretches.set("peak-month", new Date(Date.UTC(Number(month.key.slice(0, 4)), Number(month.key.slice(5, 7)), 0)).toISOString().slice(0, 10));
      chapters.push({
        id: "peak-month",
        date: `${month.key}-01`,
        dateKind: "month",
        kind: "peak-month",
        title: `Contributions peak in ${month.name}`,
        body: `${pluralize(month.total, "contribution")}. No other month of the last year had more.`,
        ...plain,
      });
    }
  }

  const quiet = projects.length > 0 ? quietStretch(year.days, year.from, startOf(projects[0])) : null;
  if (quiet) {
    stretches.set("quiet", quiet.end);
    if (quiet.after !== null) stretches.set("comeback", new Date(Date.parse(`${quiet.back}T00:00:00Z`) + (COMEBACK_DAYS - 1) * 86_400_000).toISOString().slice(0, 10));
    chapters.push({
      ...plain,
      id: "quiet",
      date: quiet.start,
      dateKind: "day",
      kind: "quiet",
      title: "It goes quiet",
      body: `Nothing on the contribution calendar from ${formatDay(quiet.start)} to ${formatDay(quiet.end)}: ${quiet.length} days, the longest gap ${quiet.sinceStart ? "since the first project" : "of the last year"}.`,
    });
    chapters.push({
      ...plain,
      id: "comeback",
      date: quiet.back,
      dateKind: "day",
      kind: "comeback",
      title: `Back after ${quiet.length} days`,
      body: quiet.after === null ? "The first contribution since the gap." : `${pluralize(quiet.after, "contribution")} in the ${COMEBACK_DAYS} days from here.`,
    });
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
    ...plain,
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
  const told = new Set(chapters.flatMap((chapter) => chapter.repos));
  const others = projects
    .filter((project) => !told.has(project.name))
    .map((project) => ({ name: project.name, date: startOf(project), commits: project.commits, technologies: project.technologies.filter((technology) => strong.has(technology)).sort() }));
  const dated = chapters.map((chapter) => ({ ...chapter, covers: chapter.dateKind === "undated" || chapter.kind === "empty" ? null : { from: chapter.date, to: stretches.get(chapter.id) ?? chapter.date } }));
  return { username, name, span, eras, chapters: dated, others, count: projectCount(report), today, ends: projects.length > 1 ? { first: projects[0].name, latest: projects.at(-1)!.name } : null };
}

function projectCount(report: StoryReport): ProjectCount {
  const original = report.repoStats.original;
  const read = report.projects.filter((project) => project.classification === "original").length;
  const own = ownOriginals(report).length;
  const counted = storyProjects(report).length;
  return { counted, original, notRead: Math.max(0, original - read), shared: read - own, profileReadme: own - counted };
}

/** The count in words; null when every original repository is in the story. */
export function countNote(count: ProjectCount): string | null {
  if (count.counted >= count.original) return null;
  const reasons = [
    count.notRead > 0 ? `${count.notRead} the analysis didn't read in detail` : null,
    count.shared > 0 ? `${count.shared} where under ${Math.round(OWN_SHARE * 100)}% of the commits are this developer's` : null,
    count.profileReadme > 0 ? "the profile README" : null,
  ].filter((reason) => reason !== null);
  if (reasons.length === 0) return null;
  return `${count.counted} of ${pluralize(count.original, "original repository", "original repositories")} ${count.counted === 1 ? "is" : "are"} in this story. Left out: ${listNames(reasons)}.`;
}

export type TimelineItem = { type: "chapter"; chapter: Chapter } | { type: "projects"; projects: ProjectLine[] };

/** Chapters and the remaining projects in date order, by year. Projects between two chapters share one item. */
export function timeline(story: Pick<OriginStory, "chapters" | "others">): Array<{ year: number; items: TimelineItem[] }> {
  const years = new Map<number, TimelineItem[]>();
  const itemsOf = (date: string) => {
    const year = Number(date.slice(0, 4));
    if (!years.has(year)) years.set(year, []);
    return years.get(year)!;
  };
  const waiting = [...story.others];
  for (const chapter of story.chapters) {
    while (waiting.length > 0 && (chapter.kind === "today" || waiting[0].date < chapter.date)) {
      const project = waiting.shift()!;
      const items = itemsOf(project.date);
      const last = items.at(-1);
      if (last?.type === "projects") last.projects.push(project);
      else items.push({ type: "projects", projects: [project] });
    }
    itemsOf(chapter.date).push({ type: "chapter", chapter });
  }
  return [...years].sort(([a], [b]) => a - b).map(([year, items]) => ({ year, items }));
}

export interface MomentWant {
  repo: string;
  commit: string;
  /** What the commit added. */
  keys: MilestoneKey[];
}

/** The commits the story shows whose message and lines haven't been read. */
export function wantedMoments(story: Pick<OriginStory, "chapters">): MomentWant[] {
  return story.chapters.flatMap(({ commit, repos }) => (commit && !commit.moment ? [{ repo: repos[0], commit: commit.oid, keys: commit.keys }] : []));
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
