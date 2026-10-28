import { topProgrammingLanguages } from "@/lib/languages";
import type { AnalysisResult } from "@/lib/schemas";

/**
 * The Code Constellation: a developer's repos as a star map. Pure and
 * deterministic: the same report always draws the same sky (positions come
 * from a hash of the username and repo names, brightness from the report's
 * own `analyzedAt`), so it can be rendered on the server, in the OG image,
 * and tested.
 *
 * - star size = commits (square-root scale)
 * - star color = main language
 * - brightness = how recently the repo was pushed
 * - lines = repos that share a code-backed technology
 */

type Project = AnalysisResult["projects"][number];
type ReportInput = Pick<AnalysisResult, "projects" | "technologies" | "languageShare" | "profile" | "meta">;

export const SKY_WIDTH = 1000;
export const SKY_HEIGHT = 560;
/** Language colors are CSS tokens --star-1 … --star-5; everything else uses --star-other. */
export const STAR_COLORS = 5;
export const MAX_STARS = 30;
export const MAX_LINKS = 40;
export const MAX_LINKS_PER_STAR = 3;
const MIN_RADIUS = 7;
const MAX_RADIUS = 28;
const MARGIN = 14;
/** Space kept between two stars' edges. */
const GAP = 6;
const BACKGROUND_DOTS = 70;
const DAY_MS = 86_400_000;
const MAX_MOONS = 5;
const FLARES = 3;

export interface Star {
  name: string;
  url: string;
  x: number;
  y: number;
  r: number;
  language: string | null;
  /** 0-based index into --star-1…5, or null for --star-other. */
  color: number | null;
  /** 0.35 (no push in a year) … 1 (pushed in the last month), relative to the report date. */
  glow: number;
  /** False for tutorials and mostly-others repos: drawn hollow, like the score discounts them. */
  counted: boolean;
  tests: boolean;
  ci: boolean;
  commits: number | null;
  authoredShare: number | null;
  technologies: string[];
  /** Order the stars are born in: oldest repo first. */
  order: number;
  /** Depth in the 3D sky, -1 (far) … 1 (near). Seeded, so it never changes for a repo. */
  z: number;
  createdAt: string;
  pushedAt: string | null;
  /** The repo's technologies, orbiting it as moons. */
  moons: Moon[];
  /** The biggest repos get diffraction spikes. */
  flare: boolean;
}

export interface Moon {
  name: string;
  /** Orbit radius beyond the star's edge, in sky units. */
  orbit: number;
  /** Radians per second. */
  speed: number;
  phase: number;
}

/** A soft colored cloud behind each language cluster. */
export interface Nebula {
  language: string;
  color: number | null;
  x: number;
  y: number;
  rx: number;
  ry: number;
}

export interface StarLink {
  from: string;
  to: string;
  technologies: string[];
}

export interface Constellation {
  width: number;
  height: number;
  stars: Star[];
  links: StarLink[];
  languages: Array<{ name: string; color: number | null; count: number }>;
  /** Technologies shared by at least two stars, most shared first. */
  technologies: Array<{ name: string; count: number }>;
  background: Array<{ x: number; y: number; r: number; delay: number }>;
  nebulae: Nebula[];
  /** First and last repo creation dates, for the time machine; null with no stars. */
  timeline: { start: string; end: string } | null;
}

// ---------------------------------------------------------------------------
// Seeded randomness (no Math.random: the picture must be reproducible)

function hash(text: string): number {
  let value = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    value ^= text.charCodeAt(index);
    value = Math.imul(value, 0x01000193);
  }
  return value >>> 0;
}

function random(seed: number): () => number {
  let state = seed || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const round = (value: number) => Math.round(value * 10) / 10;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

// ---------------------------------------------------------------------------

export function starRadius(commits: number | null): number {
  return round(clamp(MIN_RADIUS + Math.sqrt(Math.max(0, commits ?? 0)) * 2.4, MIN_RADIUS, MAX_RADIUS));
}

/** Brightness from the last push, measured against the report's own date. */
export function starGlow(pushedAt: string | null, analyzedAt: string): number {
  if (!pushedAt) return 0.35;
  const days = (Date.parse(analyzedAt) - Date.parse(pushedAt)) / DAY_MS;
  if (!Number.isFinite(days)) return 0.35;
  if (days <= 30) return 1;
  if (days >= 365) return 0.35;
  return Math.round((1 - ((days - 30) / 335) * 0.65) * 100) / 100;
}

/** The main language of every repo: the developer's most-used language that the repo has strong evidence for. */
function mainLanguages(report: ReportInput): { byRepo: Map<string, string>; order: string[] } {
  const strong = report.technologies.filter((technology) => technology.category === "language" && technology.strength === "strong");
  const ranked = topProgrammingLanguages(report, 50);
  const order = [...ranked, ...strong.map((technology) => technology.name).filter((name) => !ranked.includes(name)).sort()];
  const reposByLanguage = new Map(strong.map((technology) => [technology.name, new Set(technology.repos)]));
  const byRepo = new Map<string, string>();
  for (const project of report.projects) {
    const language = order.find((name) => reposByLanguage.get(name)?.has(project.name));
    if (language) byRepo.set(project.name, language);
  }
  return { byRepo, order };
}

const isCounted = (project: Project) => project.classification === "original";

/** Repos worth a star: everything inspected except forks and empty repos, counted ones first. */
function starProjects(projects: Project[]): Project[] {
  return projects
    .filter((project) => project.classification !== "fork" && project.classification !== "empty")
    .sort((a, b) => Number(isCounted(b)) - Number(isCounted(a)) || (b.commits ?? 0) - (a.commits ?? 0) || a.name.localeCompare(b.name))
    .slice(0, MAX_STARS);
}

/** Pushes overlapping stars apart and keeps every star inside the sky. A fixed number of passes keeps it deterministic. */
function relax(stars: Array<{ x: number; y: number; r: number }>, width: number, height: number) {
  const keepInside = (star: { x: number; y: number; r: number }) => {
    star.x = clamp(star.x, star.r + MARGIN, width - star.r - MARGIN);
    star.y = clamp(star.y, star.r + MARGIN, height - star.r - MARGIN);
  };
  for (let pass = 0; pass < 300; pass += 1) {
    let moved = false;
    for (let i = 0; i < stars.length; i += 1) {
      for (let j = i + 1; j < stars.length; j += 1) {
        const a = stars[i];
        const b = stars[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let distance = Math.hypot(dx, dy);
        const needed = a.r + b.r + GAP;
        if (distance >= needed) continue;
        if (distance < 0.01) {
          // Same spot: separate along a fixed direction from their order.
          dx = Math.cos(i + j);
          dy = Math.sin(i + j);
          distance = 1;
        }
        const push = (needed - distance) / 2 + 0.01;
        a.x -= (dx / distance) * push;
        a.y -= (dy / distance) * push;
        b.x += (dx / distance) * push;
        b.y += (dy / distance) * push;
        keepInside(a);
        keepInside(b);
        moved = true;
      }
    }
    stars.forEach(keepInside);
    if (!moved) break;
  }
}

/**
 * Lines between repos that share a technology. Each technology is drawn as
 * the shortest tree through its stars (so it reads as a constellation, not a
 * tangle), most shared technologies first, within the per-star and total caps.
 */
function buildLinks(stars: Star[]): StarLink[] {
  const byTechnology = new Map<string, Star[]>();
  for (const star of stars) for (const technology of star.technologies) (byTechnology.get(technology) ?? byTechnology.set(technology, []).get(technology)!).push(star);
  const shared = [...byTechnology.entries()].filter(([, members]) => members.length >= 2).sort(([a, x], [b, y]) => y.length - x.length || a.localeCompare(b));

  const links = new Map<string, StarLink>();
  const degree = new Map<string, number>();
  const key = (a: string, b: string) => (a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`);

  for (const [technology, members] of shared) {
    // Prim's algorithm: grow a tree from the first star by always adding the nearest outside star.
    const inside = [members[0]];
    const outside = members.slice(1);
    while (outside.length > 0) {
      let best: { from: Star; index: number; distance: number } | null = null;
      for (const from of inside) {
        outside.forEach((to, index) => {
          const distance = Math.hypot(from.x - to.x, from.y - to.y);
          if (!best || distance < best.distance) best = { from, index, distance };
        });
      }
      const { from, index } = best!;
      const [to] = outside.splice(index, 1);
      inside.push(to);

      const id = key(from.name, to.name);
      const existing = links.get(id);
      if (existing) {
        existing.technologies.push(technology);
        continue;
      }
      if (links.size >= MAX_LINKS) continue;
      if ((degree.get(from.name) ?? 0) >= MAX_LINKS_PER_STAR || (degree.get(to.name) ?? 0) >= MAX_LINKS_PER_STAR) continue;
      links.set(id, { from: from.name, to: to.name, technologies: [technology] });
      degree.set(from.name, (degree.get(from.name) ?? 0) + 1);
      degree.set(to.name, (degree.get(to.name) ?? 0) + 1);
    }
  }
  return [...links.values()];
}

export function buildConstellation(report: ReportInput, { width = SKY_WIDTH, height = SKY_HEIGHT }: { width?: number; height?: number } = {}): Constellation {
  const seed = report.profile.username.toLowerCase();
  const { byRepo, order } = mainLanguages(report);
  const projects = starProjects(report.projects);

  // Language groups, biggest first; repos without a strong language go last.
  const groups = new Map<string | null, Project[]>();
  for (const project of projects) {
    const language = byRepo.get(project.name) ?? null;
    (groups.get(language) ?? groups.set(language, []).get(language)!).push(project);
  }
  const groupOrder = [...groups.keys()].sort((a, b) => {
    if (a === null) return 1;
    if (b === null) return -1;
    return groups.get(b)!.length - groups.get(a)!.length || order.indexOf(a) - order.indexOf(b);
  });
  const colorOf = new Map<string | null, number | null>(groupOrder.map((language, index) => [language, language !== null && index < STAR_COLORS ? index : null]));

  // Each language group is a cluster; cluster centers sit on an ellipse, turned by the username.
  const turn = random(hash(seed))() * Math.PI * 2;
  const centers = groupOrder.map((_, index) => {
    if (groupOrder.length === 1) return { x: width / 2, y: height / 2 };
    const angle = turn + (index / groupOrder.length) * Math.PI * 2;
    return { x: width / 2 + Math.cos(angle) * width * 0.31, y: height / 2 + Math.sin(angle) * height * 0.27 };
  });

  const placed: Array<Omit<Star, "order">> = [];
  groupOrder.forEach((language, groupIndex) => {
    const center = centers[groupIndex];
    groups.get(language)!.forEach((project, index) => {
      const next = random(hash(`${seed}/${project.name}`));
      const r = starRadius(project.commits);
      // A golden-angle spiral packs a cluster evenly; the jitter makes it look hand-placed.
      const angle = index * 2.399963 + next() * 0.6;
      const distance = 46 * Math.sqrt(index + 0.6) + next() * 16;
      const z = round((next() * 2 - 1) * 100) / 100;
      const moons = project.technologies.slice(0, MAX_MOONS).map((name, moonIndex) => {
        const moon = random(hash(`${seed}/${project.name}/${name}`));
        return { name, orbit: round(7 + moonIndex * 4.5 + moon() * 3), speed: round((0.25 + moon() * 0.5) * (moon() < 0.5 ? -1 : 1) * 100) / 100, phase: round(moon() * Math.PI * 2 * 100) / 100 };
      });
      placed.push({
        name: project.name,
        z,
        moons,
        createdAt: project.createdAt,
        pushedAt: project.pushedAt,
        flare: false,
        url: project.url,
        x: center.x + Math.cos(angle) * distance,
        y: center.y + Math.sin(angle) * distance * 0.8,
        r,
        language,
        color: colorOf.get(language) ?? null,
        glow: starGlow(project.pushedAt, report.meta.analyzedAt),
        counted: isCounted(project),
        tests: project.practices.tests,
        ci: project.practices.ci,
        commits: project.commits,
        authoredShare: project.authoredShare,
        technologies: project.technologies,
      });
    });
  });
  relax(placed, width, height);

  const births = [...placed].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.name.localeCompare(b.name)).map((star) => star.name);
  const flares = new Set(
    placed
      .filter((star) => star.counted && (star.commits ?? 0) > 0)
      .sort((a, b) => (b.commits ?? 0) - (a.commits ?? 0) || a.name.localeCompare(b.name))
      .slice(0, FLARES)
      .map((star) => star.name),
  );
  const stars: Star[] = placed.map((star) => ({ ...star, x: round(star.x), y: round(star.y), order: births.indexOf(star.name), flare: flares.has(star.name) }));

  const nebulae: Nebula[] = groupOrder.map((language) => {
    const members = stars.filter((star) => star.language === language);
    const x = members.reduce((sum, star) => sum + star.x, 0) / members.length;
    const y = members.reduce((sum, star) => sum + star.y, 0) / members.length;
    const reach = (axis: "x" | "y", center: number) => Math.max(...members.map((star) => Math.abs(star[axis] - center) + star.r));
    return { language: language ?? "Other", color: colorOf.get(language) ?? null, x: round(x), y: round(y), rx: round(Math.max(90, reach("x", x) * 1.5)), ry: round(Math.max(70, reach("y", y) * 1.5)) };
  });
  const created = stars.map((star) => star.createdAt).sort((a, b) => Date.parse(a) - Date.parse(b));

  const technologyCounts = new Map<string, number>();
  for (const star of stars) for (const technology of star.technologies) technologyCounts.set(technology, (technologyCounts.get(technology) ?? 0) + 1);

  const sky = random(hash(`${seed}/sky`));
  const background = Array.from({ length: BACKGROUND_DOTS }, () => ({
    x: round(sky() * width),
    y: round(sky() * height),
    r: round(0.5 + sky() * 1.1),
    delay: round(sky() * 4),
  }));

  return {
    width,
    height,
    stars,
    links: buildLinks(stars),
    languages: groupOrder.map((language) => ({ name: language ?? "Other", color: colorOf.get(language) ?? null, count: groups.get(language)!.length })),
    technologies: [...technologyCounts.entries()]
      .filter(([, count]) => count >= 2)
      .sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
      .map(([name, count]) => ({ name, count })),
    background,
    nebulae,
    timeline: created.length > 0 ? { start: created[0], end: report.meta.analyzedAt } : null,
  };
}

// ---------------------------------------------------------------------------
// 3D view and the time machine

export interface Rotation {
  /** Turn around the vertical axis, radians. */
  yaw: number;
  /** Tilt around the horizontal axis, radians. */
  pitch: number;
}

/** How deep the sky is, in sky units, at z = ±1. */
export const SKY_DEPTH = 240;
const FOCAL = 900;

/**
 * Projects a point of the sky (x, y in sky units, z in -1…1) after rotating
 * the sky around its center. `scale` > 1 means nearer than the sky's plane.
 */
export function project(point: { x: number; y: number; z: number }, rotation: Rotation, sky: { width: number; height: number }): { x: number; y: number; scale: number; depth: number } {
  const cx = sky.width / 2;
  const cy = sky.height / 2;
  const x = point.x - cx;
  const y = point.y - cy;
  const z = point.z * SKY_DEPTH;
  const x1 = x * Math.cos(rotation.yaw) - z * Math.sin(rotation.yaw);
  const z1 = x * Math.sin(rotation.yaw) + z * Math.cos(rotation.yaw);
  const y2 = y * Math.cos(rotation.pitch) - z1 * Math.sin(rotation.pitch);
  const z2 = y * Math.sin(rotation.pitch) + z1 * Math.cos(rotation.pitch);
  // Positive z is toward the viewer.
  const scale = FOCAL / (FOCAL - z2);
  return { x: cx + x1 * scale, y: cy + y2 * scale, scale, depth: z2 };
}

/** Whether a star exists yet at a moment of the time machine. */
export function visibleAt(star: Pick<Star, "createdAt">, time: number): boolean {
  return Date.parse(star.createdAt) <= time;
}

const monthYear = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });

/** The observatory readouts. */
export function skyStats(constellation: Constellation): { stars: number; constellations: number; brightest: string | null; span: string | null } {
  const brightest = [...constellation.stars].sort((a, b) => (b.commits ?? 0) - (a.commits ?? 0) || a.name.localeCompare(b.name))[0];
  const { timeline } = constellation;
  const span = timeline ? (monthYear(timeline.start) === monthYear(timeline.end) ? monthYear(timeline.start) : `${monthYear(timeline.start)} – ${monthYear(timeline.end)}`) : null;
  return { stars: constellation.stars.length, constellations: constellation.technologies.length, brightest: brightest?.name ?? null, span };
}

/** One sentence for screen readers and the card's subtitle. */
export function constellationSummary(constellation: Constellation): string {
  const { stars, languages, technologies } = constellation;
  if (stars.length === 0) return "No repositories with code to draw yet.";
  const named = languages.filter((language) => language.name !== "Other");
  const biggest = [...stars].sort((a, b) => (b.commits ?? 0) - (a.commits ?? 0) || a.name.localeCompare(b.name))[0];
  const parts = [
    `${stars.length} ${stars.length === 1 ? "repository" : "repositories"}${named.length > 0 ? ` in ${named.length} ${named.length === 1 ? "language" : "languages"}` : ""}`,
    biggest.commits ? `the largest is ${biggest.name} with ${biggest.commits} ${biggest.commits === 1 ? "commit" : "commits"}` : null,
    technologies.length > 0 ? `${technologies.length} shared ${technologies.length === 1 ? "technology links" : "technologies link"} them` : null,
  ].filter(Boolean);
  return `${parts.join("; ")}.`;
}
