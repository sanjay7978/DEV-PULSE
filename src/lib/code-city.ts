import { buildConstellation } from "@/lib/constellation";
import type { AnalysisResult } from "@/lib/schemas";

/**
 * Code City: every inspected repo as a building in an isometric city. Pure
 * and deterministic (seeded, no clock): districts by language, height from
 * commits, footprint from code-backed technologies, lit windows for tests, an
 * antenna for CI, a flag when the repo is deployed, a crane when it was
 * pushed in the last 30 days, ghosts for repos the score doesn't count, and
 * a gold spire on the busiest original.
 */

export type CityReport = Pick<AnalysisResult, "profile" | "projects" | "technologies" | "languageShare" | "meta" | "scoring">;

/** Star colours as hex (they're the same in both themes), so the SVG also works as a standalone PNG. */
export const CITY_COLORS = ["#56d364", "#58a6ff", "#e3b341", "#ff7b72", "#bc8cff"];
export const OTHER_COLOR = "#9198a1";

export interface CityBuilding {
  name: string;
  url: string;
  language: string;
  color: string;
  /** World position and footprint, in cells. */
  x: number;
  y: number;
  w: number;
  d: number;
  floors: number;
  /** Not counted by the score: a fork, tutorial or mostly someone else's commits. */
  ghost: boolean;
  classification: AnalysisResult["projects"][number]["classification"];
  tests: boolean;
  ci: boolean;
  live: boolean;
  crane: boolean;
  spire: boolean;
  commits: number | null;
  authoredShare: number | null;
  technologies: string[];
  createdAt: string;
  pushedAt: string | null;
  /** Birth order, oldest first, for the intro and the time machine. */
  order: number;
}

export interface CityDistrict {
  language: string;
  color: string;
  x: number;
  y: number;
  w: number;
  d: number;
  count: number;
}

export interface City {
  buildings: CityBuilding[];
  districts: CityDistrict[];
  trees: Array<{ x: number; y: number; size: number }>;
  /** World extent in cells. */
  width: number;
  depth: number;
  timeline: { start: string; end: string } | null;
}

/** 0, 90, 180 or 270 degrees, as quarter turns. */
export type Rotation = 0 | 1 | 2 | 3;

const DAY_MS = 86_400_000;
const STREET = 1;
const MAX_FLOORS = 18;
const MAX_DISTRICTS = 6;

function hash(text: string): number {
  let value = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    value ^= text.charCodeAt(index);
    value = Math.imul(value, 0x01000193);
  }
  return value >>> 0;
}

/** Floors grow with the log of commits: houses for a handful, towers for hundreds. */
export function floorsFor(commits: number | null): number {
  return Math.max(1, Math.min(MAX_FLOORS, 1 + Math.round(Math.log2((commits ?? 0) + 1) * 1.6)));
}

/** Footprint from the number of code-backed technologies. */
export function footprintFor(technologies: number): { w: number; d: number } {
  if (technologies >= 4) return { w: 2, d: 2 };
  if (technologies >= 2) return { w: 2, d: 1 };
  return { w: 1, d: 1 };
}

/** First-fit packing of footprints into a plot `width` cells wide; returns positions and the depth used. */
function pack(items: Array<{ w: number; d: number }>, width: number): { positions: Array<{ x: number; y: number }>; depth: number } {
  const taken = new Set<string>();
  const free = (x: number, y: number, w: number, d: number) => {
    if (x + w > width) return false;
    for (let dx = 0; dx < w; dx++) for (let dy = 0; dy < d; dy++) if (taken.has(`${x + dx},${y + dy}`)) return false;
    return true;
  };
  let depth = 0;
  const positions = items.map(({ w, d }) => {
    for (let y = 0; ; y++) {
      for (let x = 0; x < width; x++) {
        if (!free(x, y, w, d)) continue;
        for (let dx = 0; dx < w; dx++) for (let dy = 0; dy < d; dy++) taken.add(`${x + dx},${y + dy}`);
        depth = Math.max(depth, y + d);
        return { x, y };
      }
    }
  });
  return { positions, depth };
}

/** Repos the score's live-demo signal found a working homepage for. */
function liveRepos(report: CityReport): Set<string> {
  const signal = report.scoring.categories.flatMap((category) => category.signals).find((item) => item.id === "live-demo");
  return new Set((signal?.evidence ?? []).map((item) => item.repo));
}

export function buildCity(report: CityReport): City {
  // Languages and colours come from the constellation, so the city and the sky agree.
  const sky = buildConstellation(report);
  const starOf = new Map(sky.stars.map((star) => [star.name, star]));
  const colorOf = (index: number | null) => (index === null ? OTHER_COLOR : (CITY_COLORS[index] ?? OTHER_COLOR));
  const live = liveRepos(report);
  const projects = report.projects.filter((project) => project.classification !== "empty");

  const busiest = projects
    .filter((project) => project.classification === "original")
    .sort((a, b) => (b.commits ?? 0) - (a.commits ?? 0) || a.name.localeCompare(b.name))[0];
  const births = [...projects].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.name.localeCompare(b.name)).map((project) => project.name);

  // Group by language (the constellation's order), capped, with the rest in "Other".
  const order = sky.languages.map((language) => language.name).filter((name) => name !== "Other").slice(0, MAX_DISTRICTS - 1);
  const groups = new Map<string, typeof projects>();
  for (const project of projects) {
    const star = starOf.get(project.name);
    const language = star?.language && order.includes(star.language) ? star.language : "Other";
    groups.set(language, [...(groups.get(language) ?? []), project]);
  }
  const districtOrder = [...groups.keys()].sort((a, b) => (a === "Other" ? 1 : b === "Other" ? -1 : groups.get(b)!.length - groups.get(a)!.length || a.localeCompare(b)));

  // Pack each district into a square-ish plot.
  const plots = districtOrder.map((language) => {
    const members = [...groups.get(language)!].sort((a, b) => {
      const fa = footprintFor(a.technologies.length);
      const fb = footprintFor(b.technologies.length);
      return fb.w * fb.d - fa.w * fa.d || (b.commits ?? 0) - (a.commits ?? 0) || a.name.localeCompare(b.name);
    });
    const cells = members.reduce((sum, project) => {
      const { w, d } = footprintFor(project.technologies.length);
      return sum + w * d;
    }, 0);
    const width = Math.max(2, Math.ceil(Math.sqrt(cells * 1.6)));
    const footprints = members.map((project) => footprintFor(project.technologies.length));
    const { positions, depth } = pack(footprints, width);
    return { language, members, footprints, positions, width, depth: Math.max(2, depth) };
  });

  // Lay the plots out in rows, with streets between them.
  const columns = Math.max(1, Math.ceil(Math.sqrt(plots.length)));
  const districts: CityDistrict[] = [];
  const buildings: CityBuilding[] = [];
  let cursorY = STREET;
  let cityWidth = 0;
  for (let row = 0; row * columns < plots.length; row++) {
    const rowPlots = plots.slice(row * columns, row * columns + columns);
    let cursorX = STREET;
    for (const plot of rowPlots) {
      const star = plot.members.map((project) => starOf.get(project.name)).find(Boolean);
      const color = plot.language === "Other" ? OTHER_COLOR : colorOf(star?.color ?? null);
      districts.push({ language: plot.language, color, x: cursorX, y: cursorY, w: plot.width, d: plot.depth, count: plot.members.length });
      plot.members.forEach((project, index) => {
        const { w, d } = plot.footprints[index];
        const position = plot.positions[index];
        const pushedDays = project.pushedAt ? (Date.parse(report.meta.analyzedAt) - Date.parse(project.pushedAt)) / DAY_MS : Infinity;
        buildings.push({
          name: project.name,
          url: project.url,
          language: plot.language,
          color: colorOf(starOf.get(project.name)?.color ?? null),
          x: cursorX + position.x,
          y: cursorY + position.y,
          w,
          d,
          floors: floorsFor(project.commits),
          ghost: project.classification !== "original",
          classification: project.classification,
          tests: project.practices.tests,
          ci: project.practices.ci,
          live: live.has(project.name),
          crane: pushedDays >= 0 && pushedDays <= 30,
          spire: busiest?.name === project.name,
          commits: project.commits,
          authoredShare: project.authoredShare,
          technologies: project.technologies,
          createdAt: project.createdAt,
          pushedAt: project.pushedAt,
          order: births.indexOf(project.name),
        });
      });
      cursorX += plot.width + STREET;
    }
    cityWidth = Math.max(cityWidth, cursorX);
    cursorY += Math.max(...rowPlots.map((plot) => plot.depth)) + STREET;
  }

  // Trees on the empty lots inside each district, seeded so the city is the same every time.
  const occupied = new Set(buildings.flatMap((building) => Array.from({ length: building.w * building.d }, (_, index) => `${building.x + (index % building.w)},${building.y + Math.floor(index / building.w)}`)));
  const trees: City["trees"] = [];
  for (const district of districts) {
    for (let x = district.x; x < district.x + district.w; x++) {
      for (let y = district.y; y < district.y + district.d; y++) {
        if (occupied.has(`${x},${y}`)) continue;
        const roll = hash(`${report.profile.username}/${x},${y}`) / 4294967296;
        if (roll < 0.7) trees.push({ x: x + 0.5, y: y + 0.5, size: 0.28 + (roll % 0.1) * 1.5 });
      }
    }
  }

  const created = projects.map((project) => project.createdAt).sort((a, b) => Date.parse(a) - Date.parse(b));
  return {
    buildings,
    districts,
    trees,
    width: Math.max(cityWidth, STREET * 2),
    depth: Math.max(cursorY, STREET * 2),
    timeline: created.length > 0 ? { start: created[0], end: created[created.length - 1] } : null,
  };
}

// ---------------------------------------------------------------------------
// Isometric view

/** Cell size on screen: a 2:1 isometric diamond, and the height of one floor. */
export const ISO = { tile: 40, floor: 11 };

/** Rotates a world point around the city by quarter turns. */
export function rotatePoint(x: number, y: number, rotation: Rotation, city: Pick<City, "width" | "depth">): { x: number; y: number } {
  switch (rotation) {
    case 0:
      return { x, y };
    case 1:
      return { x: city.depth - y, y: x };
    case 2:
      return { x: city.width - x, y: city.depth - y };
    case 3:
      return { x: y, y: city.width - x };
  }
}

/** A footprint after rotation: still axis-aligned, with its new near corner. */
export function rotateRect(rect: { x: number; y: number; w: number; d: number }, rotation: Rotation, city: Pick<City, "width" | "depth">): { x: number; y: number; w: number; d: number } {
  const a = rotatePoint(rect.x, rect.y, rotation, city);
  const b = rotatePoint(rect.x + rect.w, rect.y + rect.d, rotation, city);
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), d: Math.abs(b.y - a.y) };
}

/** World (x, y, height in floors) to screen. */
export function isoPoint(x: number, y: number, z = 0): { x: number; y: number } {
  return { x: ((x - y) * ISO.tile) / 2, y: ((x + y) * ISO.tile) / 4 - z * ISO.floor };
}

/** Painter's order for a rotation: farther footprints first. */
export function drawOrder<T extends { x: number; y: number; w: number; d: number }>(items: T[], rotation: Rotation, city: Pick<City, "width" | "depth">): T[] {
  return [...items].sort((a, b) => {
    const ra = rotateRect(a, rotation, city);
    const rb = rotateRect(b, rotation, city);
    return ra.x + ra.w + ra.y + ra.d - (rb.x + rb.w + rb.y + rb.d) || ra.x - rb.x;
  });
}

/** The screen box that fits the whole city at a rotation (with room for the tallest tower). */
export function viewBox(city: Pick<City, "width" | "depth" | "buildings">, rotation: Rotation): { x: number; y: number; width: number; height: number } {
  const tallest = Math.max(1, ...city.buildings.map((building) => building.floors));
  const size = rotation % 2 === 0 ? { w: city.width, d: city.depth } : { w: city.depth, d: city.width };
  const corners = [isoPoint(0, 0), isoPoint(size.w, 0), isoPoint(0, size.d), isoPoint(size.w, size.d)];
  const minX = Math.min(...corners.map((point) => point.x)) - ISO.tile;
  const maxX = Math.max(...corners.map((point) => point.x)) + ISO.tile;
  const minY = Math.min(...corners.map((point) => point.y)) - (tallest + 6) * ISO.floor;
  const maxY = Math.max(...corners.map((point) => point.y)) + ISO.tile / 2;
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/** Time machine: has this repo been created by `time` (ms)? */
export function builtBy(building: Pick<CityBuilding, "createdAt">, time: number): boolean {
  return Date.parse(building.createdAt) <= time;
}

/** One sentence for screen readers. */
export function citySummary(city: City): string {
  if (city.buildings.length === 0) return "An empty city: no repositories to build yet.";
  const tallest = [...city.buildings].sort((a, b) => b.floors - a.floors || a.name.localeCompare(b.name))[0];
  const counted = city.buildings.filter((building) => !building.ghost).length;
  const tested = city.buildings.filter((building) => building.tests && !building.ghost).length;
  return `${city.buildings.length} buildings in ${city.districts.length} ${city.districts.length === 1 ? "district" : "districts"}, ${counted} of them counted by the score and ${tested} with tests (lit windows). The tallest is ${tallest.name}, ${tallest.floors} floors.`;
}

/** Mixes a hex colour toward white (amount > 0) or black (amount < 0). */
export function shade(hex: string, amount: number): string {
  const value = Number.parseInt(hex.slice(1), 16);
  const channels = [value >> 16, (value >> 8) & 255, value & 255].map((channel) => Math.round(amount >= 0 ? channel + (255 - channel) * amount : channel * (1 + amount)));
  return `#${channels.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}
