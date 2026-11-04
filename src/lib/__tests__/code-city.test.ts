import { describe, expect, it } from "vitest";
import demoReport from "@/demo/demo-report.json";
import { buildCity, builtBy, citySummary, drawOrder, floorsFor, footprintFor, rotateRect, type Rotation } from "@/lib/code-city";
import { analysisResultSchema } from "@/lib/schemas";

const demo = analysisResultSchema.parse(demoReport);
const city = buildCity(demo);
const cells = (building: { x: number; y: number; w: number; d: number }) =>
  Array.from({ length: building.w * building.d }, (_, index) => `${building.x + (index % building.w)},${building.y + Math.floor(index / building.w)}`);

describe("buildCity", () => {
  it("builds one building per inspected repo, deterministically", () => {
    const repos = demo.projects.filter((project) => project.classification !== "empty");
    expect(city.buildings.map((building) => building.name).sort()).toEqual(repos.map((project) => project.name).sort());
    expect(buildCity(demo)).toEqual(city);
  });

  it("never overlaps two buildings, or a building and a tree", () => {
    const taken = new Set<string>();
    for (const building of city.buildings) {
      for (const cell of cells(building)) {
        expect(taken.has(cell)).toBe(false);
        taken.add(cell);
      }
    }
    for (const tree of city.trees) expect(taken.has(`${Math.floor(tree.x)},${Math.floor(tree.y)}`)).toBe(false);
  });

  it("keeps every building inside its district", () => {
    for (const building of city.buildings) {
      const district = city.districts.find((item) => item.language === building.language)!;
      expect(building.x).toBeGreaterThanOrEqual(district.x);
      expect(building.y).toBeGreaterThanOrEqual(district.y);
      expect(building.x + building.w).toBeLessThanOrEqual(district.x + district.w);
      expect(building.y + building.d).toBeLessThanOrEqual(district.y + district.d);
    }
  });

  it("draws features only from evidence", () => {
    const byName = new Map(demo.projects.map((project) => [project.name, project]));
    for (const building of city.buildings) {
      const project = byName.get(building.name)!;
      expect(building.tests).toBe(project.practices.tests);
      expect(building.ci).toBe(project.practices.ci);
      expect(building.ghost).toBe(project.classification !== "original");
    }
    const live = new Set(demo.scoring.categories.flatMap((category) => category.signals).find((signal) => signal.id === "live-demo")!.evidence.map((item) => item.repo));
    for (const building of city.buildings) expect(building.live).toBe(live.has(building.name));
  });

  it("puts the spire on the busiest original repo, and only there", () => {
    const spires = city.buildings.filter((building) => building.spire);
    expect(spires).toHaveLength(1);
    const busiest = Math.max(...demo.projects.filter((project) => project.classification === "original").map((project) => project.commits ?? 0));
    expect(spires[0].commits).toBe(busiest);
    expect(spires[0].ghost).toBe(false);
  });

  it("an empty profile is an empty city", () => {
    const empty = buildCity({ ...demo, projects: [] });
    expect(empty.buildings).toEqual([]);
    expect(empty.timeline).toBeNull();
    expect(citySummary(empty)).toContain("empty city");
  });
});

describe("shapes", () => {
  it("grows floors with commits, within limits", () => {
    expect(floorsFor(0)).toBe(1);
    expect(floorsFor(10)).toBeLessThan(floorsFor(100));
    expect(floorsFor(100)).toBeLessThan(floorsFor(1000));
    expect(floorsFor(1_000_000)).toBe(18);
  });

  it("widens with code-backed technologies", () => {
    expect(footprintFor(1)).toEqual({ w: 1, d: 1 });
    expect(footprintFor(3)).toEqual({ w: 2, d: 1 });
    expect(footprintFor(5)).toEqual({ w: 2, d: 2 });
  });
});

describe("views", () => {
  it("rotations keep every footprint the same size and inside the city", () => {
    for (const rotation of [0, 1, 2, 3] as Rotation[]) {
      const size = rotation % 2 === 0 ? { w: city.width, d: city.depth } : { w: city.depth, d: city.width };
      for (const building of city.buildings) {
        const rect = rotateRect(building, rotation, city);
        expect(rect.w * rect.d).toBe(building.w * building.d);
        expect(rect.x).toBeGreaterThanOrEqual(0);
        expect(rect.y).toBeGreaterThanOrEqual(0);
        expect(rect.x + rect.w).toBeLessThanOrEqual(size.w);
        expect(rect.y + rect.d).toBeLessThanOrEqual(size.d);
      }
    }
  });

  it("draws far buildings before near ones", () => {
    for (const rotation of [0, 1, 2, 3] as Rotation[]) {
      const ordered = drawOrder(city.buildings, rotation, city);
      expect(ordered).toHaveLength(city.buildings.length);
      const depth = ordered.map((building) => {
        const rect = rotateRect(building, rotation, city);
        return rect.x + rect.w + rect.y + rect.d;
      });
      expect(depth).toEqual([...depth].sort((a, b) => a - b));
    }
  });

  it("the time machine only shows repos created by then", () => {
    const oldest = [...city.buildings].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))[0];
    const start = Date.parse(city.timeline!.start);
    expect(builtBy(oldest, start)).toBe(true);
    expect(city.buildings.filter((building) => builtBy(building, start - 1))).toHaveLength(0);
    expect(city.buildings.every((building) => builtBy(building, Date.parse(city.timeline!.end)))).toBe(true);
  });
});
