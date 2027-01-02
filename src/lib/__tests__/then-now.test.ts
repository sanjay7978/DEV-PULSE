import { describe, expect, it } from "vitest";
import type { Milestones } from "@/lib/milestones";
import { type LineOrigin, pickCode, thenNow } from "@/lib/then-now";
import { yearRing } from "@/lib/year-ring";

const COMMIT = "a".repeat(40);
const GOOD = ["const x = 1;", "", "export async function load(id) {", "  const row = await db.find(id);", "  if (!row) throw new Error('missing');", "  return row.value;", "}", "", "load(1);"];
const file = (lines: string[], origin: (n: number) => LineOrigin = () => ({ login: "Dev", date: "2026-03-01" }), path = "src/load.js") => ({ path, text: lines.join("\n"), origins: new Map(lines.map((_, index) => [index + 1, origin(index + 1)])) });

describe("pickCode", () => {
  it("takes a whole function with its real line numbers, dated by its newest line", () => {
    const event = pickCode("dev", COMMIT, [file(GOOD, (n) => ({ login: "Dev", date: n === 5 ? "2026-04-02" : "2026-03-01" }))]);
    expect(event).toMatchObject({ date: "2026-04-02", commit: COMMIT, moment: { message: null, snippet: { path: "src/load.js" } } });
    expect(event!.moment!.snippet!.lines.map((line) => [line.n, line.text])).toEqual(GOOD.slice(2, 7).map((text, index) => [index + 3, text]));
  });

  it("shows nothing when one of the lines is someone else's, or can't be attributed", () => {
    for (const login of ["someone", null]) expect(pickCode("dev", COMMIT, [file(GOOD, (n) => ({ login: n === 4 ? login : "dev", date: "2026-03-01" }))])).toBeNull();
    expect(pickCode("dev", COMMIT, [{ ...file(GOOD), origins: new Map() }])).toBeNull();
  });

  it("never shows secrets, blocked paths, generated code or scaffolding", () => {
    const withLine = (text: string) => GOOD.map((line, index) => (index === 3 ? text : line));
    expect(pickCode("dev", COMMIT, [file(withLine('  const password = "hunter2222";'))])).toBeNull();
    expect(pickCode("dev", COMMIT, [file([...GOOD, `const key = "${["AKIA", "IOSFODNN7EXAMPLE"].join("")}";`])])).toBeNull();
    expect(pickCode("dev", COMMIT, [file(GOOD, undefined, "dist/load.js")])).toBeNull();
    expect(pickCode("dev", COMMIT, [file(["// @generated", ...GOOD])])).toBeNull();
    expect(pickCode("dev", COMMIT, [file(withLine("  x\u202e();"))])).toBeNull();
    expect(pickCode("dev", COMMIT, [file(["function App() {", "  return null;", "}"])])).toBeNull();
  });

  it("never returns more than the stored shape allows", () => {
    const long = ["function big(a) {", ...Array.from({ length: 30 }, (_, index) => `  if (a > ${index}) return ${index};`), "}"];
    expect(pickCode("dev", COMMIT, [file(long)])!.moment!.snippet!.lines).toHaveLength(8);
  });
});

describe("thenNow", () => {
  const code = (date: string) => ({ code: { date, commit: COMMIT, moment: { message: null, snippet: { path: "a.js", lines: [1, 2, 3].map((n) => ({ n, text: "x", hit: false })) } } } });
  const ends = { first: "one", latest: "two" };
  const pair = (milestones: Milestones, story: Parameters<typeof thenNow>[0] = { ends }) => thenNow(story, milestones);

  it("needs two projects, two good snippets, and a month between them", () => {
    expect(pair({ one: code("2026-01-01"), two: code("2026-03-01") })).toMatchObject({ then: { repo: "one" }, now: { repo: "two" } });
    expect(pair({ one: code("2026-01-01"), two: code("2026-01-20") })).toBeNull();
    expect(pair({ one: code("2026-03-01"), two: code("2026-01-01") })).toBeNull();
    expect(pair({ one: code("2026-01-01"), two: { code: null } })).toBeNull();
    expect(pair({ two: code("2026-03-01") })).toBeNull();
    expect(pair({ one: code("2026-01-01") }, { ends: null })).toBeNull();
  });
});

describe("yearRing", () => {
  it("draws one ray per day, at the day's own level", () => {
    const rays = yearRing([0, 1, 0, 9, 3]).map((path) => path.split("M").length - 1);
    expect(rays[0]).toBe(2);
    expect(rays.reduce((sum, count) => sum + count, 0)).toBe(5);
    expect(yearRing([]).join("")).toBe("");
    expect(yearRing(Array(365).fill(0))[0].split("M")).toHaveLength(366);
  });
});
