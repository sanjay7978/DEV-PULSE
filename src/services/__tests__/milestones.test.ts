import { beforeEach, describe, expect, it, vi } from "vitest";
import demoReport from "@/lib/__tests__/fixtures/sample-report.json";
import { wantedMilestones } from "@/lib/milestones";
import { analysisResultSchema } from "@/lib/schemas";
import { startMilestones, waitForMilestones } from "@/services/milestones";

const mocks = vi.hoisted(() => ({ cached: vi.fn(), store: vi.fn(), fetch: vi.fn(), limit: vi.fn(), optedOut: vi.fn() }));
vi.mock("@/lib/milestones-cache", async () => ({
  cachedEvents: (rows: Map<string, { events: object }> | null) => Object.fromEntries([...(rows ?? [])].map(([repo, row]) => [repo, row.events])),
  getCachedMilestones: mocks.cached,
  storeMilestones: mocks.store,
  deleteExpiredMilestones: vi.fn(),
}));
vi.mock("@/lib/rate-limit", () => ({ consumeRateLimits: mocks.limit }));
vi.mock("@/lib/opt-out", () => ({ isOptedOut: mocks.optedOut }));
vi.mock("@/services/github/milestones", () => ({ fetchMilestones: mocks.fetch }));

const report = analysisResultSchema.parse(demoReport);
const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn() };
const event = { date: "2026-09-17", commit: "a".repeat(40) };
const REPO = "kernel-log-root-cause-analyzer";
const wants = wantedMilestones(report);
/** Everything cached, except `tests` of one repo. */
const almost = (failed: string[] = []) => new Map(wants.map(({ repo, keys }) => [repo, { events: Object.fromEntries(keys.filter((key) => repo !== REPO || key !== "tests").map((key) => [key, event])), failed: repo === REPO ? failed : [] }]));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.limit.mockResolvedValue({ allowed: true });
  mocks.optedOut.mockResolvedValue(false);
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
