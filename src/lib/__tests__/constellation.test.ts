import { describe, expect, it } from "vitest";
import demoReport from "@/lib/__tests__/fixtures/sample-report.json";
import { buildConstellation, constellationSummary, MAX_LINKS, MAX_LINKS_PER_STAR, MAX_STARS, project as projectPoint, skyStats, starGlow, starRadius, visibleAt } from "@/lib/constellation";
import { type AnalysisResult, analysisResultSchema } from "@/lib/schemas";

const demo = analysisResultSchema.parse(demoReport);
type Project = AnalysisResult["projects"][number];

const project = (name: string, overrides: Partial<Project> = {}): Project => ({
  name,
  url: `https://github.com/dev/${name}`,
  description: null,
  topics: [],
  createdAt: "2026-01-01T00:00:00Z",
  pushedAt: "2026-09-01T00:00:00Z",
  classification: "original",
  commits: 10,
  authoredShare: 1,
  technologies: [],
  practices: { tests: false, ci: false },
  ...overrides,
});

function report(projects: Project[], languages: Record<string, string[]> = {}, username = "dev"): AnalysisResult {
  return {
    ...demo,
    profile: { ...demo.profile, username },
    projects,
    technologies: Object.entries(languages).map(([name, repos]) => ({ name, category: "language" as const, strength: "strong" as const, repos })),
    languageShare: Object.fromEntries(Object.entries(languages).map(([name, repos]) => [name, repos.length])),
    meta: { ...demo.meta, analyzedAt: "2026-10-01T00:00:00Z" },
  };
}

describe("buildConstellation", () => {
  it("draws the same sky for the same report", () => {
    expect(buildConstellation(demo)).toEqual(buildConstellation(demo));
  });

  it("draws a different sky for a different developer", () => {
    const projects = [project("a"), project("b"), project("c")];
    const one = buildConstellation(report(projects, {}, "alice"));
    const two = buildConstellation(report(projects, {}, "bob"));
    expect(one.stars.map((star) => [star.x, star.y])).not.toEqual(two.stars.map((star) => [star.x, star.y]));
  });

  it("leaves out forks and empty repos, and draws discounted repos hollow", () => {
    const sky = buildConstellation(
      report([project("mine"), project("forked", { classification: "fork" }), project("blank", { classification: "empty" }), project("clone", { classification: "tutorial" })]),
    );
    expect(sky.stars.map((star) => star.name).sort()).toEqual(["clone", "mine"]);
    expect(sky.stars.find((star) => star.name === "clone")?.counted).toBe(false);
    expect(sky.stars.find((star) => star.name === "mine")?.counted).toBe(true);
  });

  it("keeps every star inside the sky without overlapping", () => {
    const crowded = Array.from({ length: 40 }, (_, index) => project(`repo-${index}`, { commits: 400 }));
    for (const input of [demo, report(crowded)]) {
      const sky = buildConstellation(input);
      expect(sky.stars.length).toBeLessThanOrEqual(MAX_STARS);
      for (const star of sky.stars) {
        expect(star.x - star.r).toBeGreaterThanOrEqual(0);
        expect(star.y - star.r).toBeGreaterThanOrEqual(0);
        expect(star.x + star.r).toBeLessThanOrEqual(sky.width);
        expect(star.y + star.r).toBeLessThanOrEqual(sky.height);
      }
      for (const [index, a] of sky.stars.entries()) {
        for (const b of sky.stars.slice(index + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(a.r + b.r);
      }
    }
  });

  it("colors stars by main language, biggest language first", () => {
    const sky = buildConstellation(report([project("a"), project("b"), project("c"), project("d")], { Python: ["a"], TypeScript: ["b", "c"] }));
    expect(sky.languages).toEqual([
      { name: "TypeScript", color: 0, count: 2 },
      { name: "Python", color: 1, count: 1 },
      { name: "Other", color: null, count: 1 },
    ]);
    expect(sky.stars.find((star) => star.name === "d")).toMatchObject({ language: null, color: null });
  });

  it("only links repos that share a technology, within the caps", () => {
    const projects = [
      ...Array.from({ length: 8 }, (_, index) => project(`react-${index}`, { technologies: ["React"] })),
      project("api", { technologies: ["Express.js"] }),
      project("alone", { technologies: ["Docker"] }),
    ];
    const sky = buildConstellation(report(projects));
    const byName = new Map(sky.stars.map((star) => [star.name, star]));
    for (const link of sky.links) {
      for (const technology of link.technologies) {
        expect(byName.get(link.from)?.technologies).toContain(technology);
        expect(byName.get(link.to)?.technologies).toContain(technology);
      }
    }
    // Eight React repos make a tree of seven lines; Express.js and Docker have no partner.
    expect(sky.links).toHaveLength(7);
    expect(sky.technologies).toEqual([{ name: "React", count: 8 }]);

    const degree = new Map<string, number>();
    for (const link of buildConstellation(demo).links) for (const name of [link.from, link.to]) degree.set(name, (degree.get(name) ?? 0) + 1);
    expect(Math.max(...degree.values())).toBeLessThanOrEqual(MAX_LINKS_PER_STAR);
    expect(buildConstellation(demo).links.length).toBeLessThanOrEqual(MAX_LINKS);
  });

  it("sizes stars by commits", () => {
    expect(starRadius(null)).toBe(starRadius(0));
    expect(starRadius(4)).toBeLessThan(starRadius(25));
    expect(starRadius(100_000)).toBe(starRadius(10_000));
  });

  it("measures brightness against the report date, not the clock", () => {
    expect(starGlow("2026-09-20T00:00:00Z", "2026-10-01T00:00:00Z")).toBe(1);
    expect(starGlow("2024-01-01T00:00:00Z", "2026-10-01T00:00:00Z")).toBe(0.35);
    expect(starGlow(null, "2026-10-01T00:00:00Z")).toBe(0.35);
    const middle = starGlow("2026-04-01T00:00:00Z", "2026-10-01T00:00:00Z");
    expect(middle).toBeGreaterThan(0.35);
    expect(middle).toBeLessThan(1);
  });

  it("handles a profile with no repos or a single repo", () => {
    expect(buildConstellation(report([])).stars).toEqual([]);
    const single = buildConstellation(report([project("solo")]));
    expect(single.stars).toHaveLength(1);
    // Near the middle of the sky.
    expect(Math.hypot(single.stars[0].x - single.width / 2, single.stars[0].y - single.height / 2)).toBeLessThan(80);
  });
});

describe("constellationSummary", () => {
  it("describes the sky in one sentence", () => {
    expect(constellationSummary(buildConstellation(demo))).toBe(
      "22 repositories in 3 languages; the largest is kernel-log-root-cause-analyzer with 19 commits; 5 shared technologies link them.",
    );
    expect(constellationSummary(buildConstellation(report([])))).toBe("No repositories with code to draw yet.");
  });
});

describe("the 3D sky", () => {
  it("gives every star a fixed depth, moons for its technologies, and flares for the biggest repos", () => {
    const sky = buildConstellation(demo);
    for (const star of sky.stars) {
      expect(star.z).toBeGreaterThanOrEqual(-1);
      expect(star.z).toBeLessThanOrEqual(1);
      expect(star.moons.map((moon) => moon.name)).toEqual(star.technologies.slice(0, 5));
    }
    const flares = sky.stars.filter((star) => star.flare);
    expect(flares).toHaveLength(3);
    expect(flares.every((star) => star.counted)).toBe(true);
    expect(flares.map((star) => star.name)).toContain("kernel-log-root-cause-analyzer");
    expect(buildConstellation(demo).stars.map((star) => [star.z, star.moons])).toEqual(sky.stars.map((star) => [star.z, star.moons]));
  });

  it("puts one nebula behind each language cluster", () => {
    const sky = buildConstellation(demo);
    expect(sky.nebulae.map((nebula) => nebula.language)).toEqual(sky.languages.map((language) => language.name));
    for (const nebula of sky.nebulae) {
      const members = sky.stars.filter((star) => (star.language ?? "Other") === nebula.language);
      for (const star of members) {
        expect(Math.abs(star.x - nebula.x)).toBeLessThanOrEqual(nebula.rx);
        expect(Math.abs(star.y - nebula.y)).toBeLessThanOrEqual(nebula.ry);
      }
    }
  });

  it("projects the center in place and brings near stars closer", () => {
    const sky = { width: 1000, height: 560 };
    const turned = { yaw: 0.3, pitch: -0.1 };
    expect(projectPoint({ x: 500, y: 280, z: 0 }, turned, sky)).toMatchObject({ x: 500, y: 280, scale: 1 });
    const near = projectPoint({ x: 700, y: 280, z: 1 }, { yaw: 0, pitch: 0 }, sky);
    const far = projectPoint({ x: 700, y: 280, z: -1 }, { yaw: 0, pitch: 0 }, sky);
    expect(near.scale).toBeGreaterThan(1);
    expect(far.scale).toBeLessThan(1);
    expect(near.x - 500).toBeGreaterThan(far.x - 500);
  });

  it("orders births by creation date for the time machine", () => {
    const sky = buildConstellation(
      report([project("newest", { createdAt: "2026-06-01T00:00:00Z" }), project("oldest", { createdAt: "2025-01-01T00:00:00Z" }), project("middle", { createdAt: "2025-09-01T00:00:00Z" })]),
    );
    const byOrder = [...sky.stars].sort((a, b) => a.order - b.order).map((star) => star.name);
    expect(byOrder).toEqual(["oldest", "middle", "newest"]);
    expect(sky.timeline).toEqual({ start: "2025-01-01T00:00:00Z", end: "2026-10-01T00:00:00Z" });
    const cutoff = Date.parse("2025-10-01T00:00:00Z");
    expect(sky.stars.filter((star) => visibleAt(star, cutoff)).map((star) => star.name).sort()).toEqual(["middle", "oldest"]);
    expect(buildConstellation(report([])).timeline).toBeNull();
  });

  it("summarizes the sky for the observatory readouts", () => {
    expect(skyStats(buildConstellation(demo))).toEqual({ stars: 22, constellations: 5, brightest: "kernel-log-root-cause-analyzer", span: expect.stringMatching(/^\w{3} \d{4} – \w{3} \d{4}$/) });
    expect(skyStats(buildConstellation(report([])))).toEqual({ stars: 0, constellations: 0, brightest: null, span: null });
  });
});
