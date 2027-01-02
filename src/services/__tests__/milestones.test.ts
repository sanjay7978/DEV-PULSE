import { beforeEach, describe, expect, it, vi } from "vitest";
import demoReport from "@/lib/__tests__/fixtures/sample-report.json";
import { type Milestones, wantedMilestones } from "@/lib/milestones";
import { originStory } from "@/lib/origin-story";
import { analysisResultSchema } from "@/lib/schemas";
import { startMilestones, waitForMilestones } from "@/services/milestones";

const mocks = vi.hoisted(() => ({ cached: vi.fn(), store: vi.fn(), fetch: vi.fn(), moments: vi.fn(), code: vi.fn(), limit: vi.fn(), optedOut: vi.fn() }));
vi.mock("@/lib/milestones-cache", async () => ({
  cachedEvents: (rows: Map<string, { events: object }> | null) => Object.fromEntries([...(rows ?? [])].map(([repo, row]) => [repo, row.events])),
  getCachedMilestones: mocks.cached,
  storeMilestones: mocks.store,
  deleteExpiredMilestones: vi.fn(),
}));
vi.mock("@/lib/rate-limit", () => ({ consumeRateLimits: mocks.limit }));
vi.mock("@/lib/opt-out", () => ({ isOptedOut: mocks.optedOut }));
vi.mock("@/services/github/milestones", () => ({ fetchMilestones: mocks.fetch, fetchMoments: mocks.moments, MAX_MOMENT_REQUESTS: 24 }));
vi.mock("@/services/github/then-now", () => ({ fetchCode: mocks.code }));

const report = analysisResultSchema.parse(demoReport);
const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn() };
const moment = { message: "add tests", snippet: null };
const unread = { date: "2026-09-17", commit: "a".repeat(40) };
const event = { ...unread, moment };
const REPO = "kernel-log-root-cause-analyzer";
const wants = wantedMilestones(report);
/** The projects "Then vs now" shows. */
const ends = Object.values(originStory(report, {}).ends!);
/** Everything cached, except `tests` of one repo. */
const almost = (failed: string[] = [], code = true): Map<string, { events: Milestones[string]; failed: string[] }> => new Map([...(code ? ends.map((repo) => [repo, { events: { code: null } as Milestones[string], failed: [] as string[] }] as const) : []), ...wants.map(({ repo, keys }) => [repo, { events: Object.fromEntries(keys.filter((key) => repo !== REPO || key !== "tests").map((key) => [key, event]).concat(code && ends.includes(repo) ? [["code", null as never]] : [])), failed: repo === REPO ? failed : [] }] as const)]);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.limit.mockResolvedValue({ allowed: true });
  mocks.optedOut.mockResolvedValue(false);
  mocks.code.mockResolvedValue(null);
  mocks.moments.mockImplementation(async (_owner: string, asked: object[]) => asked.map((want) => ({ want, moment })));
  mocks.fetch.mockImplementation(async (_owner: string, asked: typeof wants, options: { onRepo: (lookup: object) => void }) => {
    const lookups = asked.map(({ repo, keys }) => ({ repo, events: Object.fromEntries(keys.map((key) => [key, event])), failed: [] }));
    lookups.forEach(options.onRepo);
    return lookups;
  });
});

describe("startMilestones", () => {
  it("reads only what the cache doesn't have, and keeps what it has", async () => {
    mocks.cached.mockResolvedValue(almost());
    const lookup = await startMilestones(report, log);
    const known = await waitForMilestones(lookup, 1_000);
    await lookup.work;
    expect(mocks.fetch.mock.calls[0][1]).toEqual([{ repo: REPO, keys: ["tests"] }]);
    expect(known[REPO]).toEqual({ "tech:pytest": event, tests: event });
    // First a claim, so a second visitor doesn't ask too; then the answer.
    expect(mocks.store.mock.calls.map((call) => call[2])).toEqual([{ events: { "tech:pytest": event }, failed: ["tests"] }, { events: { "tech:pytest": event, tests: event }, failed: [] }]);
  });

  it("asks GitHub nothing for a key that just failed, over the hourly limit, or without the table", async () => {
    mocks.cached.mockResolvedValue(almost(["tests"]));
    expect((await startMilestones(report, log)).work).toBeNull();
    mocks.cached.mockResolvedValue(new Map());
    mocks.limit.mockResolvedValue({ allowed: false });
    expect((await startMilestones(report, log)).work).toBeNull();
    mocks.cached.mockResolvedValue(null);
    expect(await startMilestones(report, log)).toEqual({ events: {}, work: null });
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("reads the two snippets of Then vs now once, and a failed read isn't an answer", async () => {
    const snippet = { ...unread, moment: { message: null, snippet: null } };
    mocks.cached.mockResolvedValue(almost(["tests"], false));
    mocks.code.mockResolvedValueOnce(snippet).mockRejectedValueOnce(new Error("timeout"));
    const lookup = await startMilestones(report, log);
    await lookup.work;
    expect(mocks.code.mock.calls.map((call) => call[1])).toEqual(ends);
    expect(lookup.events[ends[0]].code).toEqual(snippet);
    const stored = new Map(mocks.store.mock.calls.map((call) => [call[1], call[2]]));
    expect(stored.get(ends[0]).events.code).toEqual(snippet);
    expect(stored.get(ends[1]).failed).toContain("code");
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("reads the commits the story shows once, without asking for the dates again", async () => {
    const rows = almost();
    rows.get(REPO)!.events = Object.fromEntries(wants.find((want) => want.repo === REPO)!.keys.map((key) => [key, unread]));
    mocks.cached.mockResolvedValue(rows);
    const known = await waitForMilestones(await startMilestones(report, log), 1_000);
    expect(mocks.fetch).not.toHaveBeenCalled();
    const asked = mocks.moments.mock.calls[0][1];
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.every((want: { repo: string }) => want.repo === REPO)).toBe(true);
    expect(known[REPO]![asked[0].keys[0]]).toEqual(event);
    expect(mocks.store).toHaveBeenCalledTimes(1);

    // A commit that couldn't be read keeps its date, and isn't asked for again until the row expires.
    mocks.moments.mockImplementation(async (_owner: string, list: object[]) => list.map((want) => ({ want, moment: null })));
    await (await startMilestones(report, log)).work;
    const stored = mocks.store.mock.calls.at(-1)![2];
    expect(stored.events.tests ?? stored.events["tech:pytest"]).toEqual(unread);
    expect(stored.failed[0]).toMatch(/^moment:/);
    rows.get(REPO)!.failed = stored.failed;
    expect((await startMilestones(report, log)).work).toBeNull();
  });

  it("stops waiting for a slow GitHub, and never throws", async () => {
    mocks.cached.mockResolvedValue(almost());
    mocks.fetch.mockReturnValue(new Promise(() => {}));
    expect((await waitForMilestones(await startMilestones(report, log), 10))[REPO]).toEqual({ "tech:pytest": event });
    mocks.cached.mockRejectedValue(new Error("database down"));
    expect(await startMilestones(report, log)).toEqual({ events: {}, work: null });
  });

  it("stores no dates for a profile removed while GitHub answered", async () => {
    mocks.cached.mockResolvedValue(almost());
    mocks.optedOut.mockResolvedValue(true);
    await (await startMilestones(report, log)).work;
    expect(mocks.store).toHaveBeenCalledTimes(1);
  });
});
