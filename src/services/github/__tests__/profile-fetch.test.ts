import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchGitHubProfile } from "../profile";

vi.mock("@/lib/env", () => ({ getGitHubEnv: () => ({ GITHUB_TOKEN: "test-token", HOMEPAGE_PROBES: "disabled" }) }));
vi.mock("@/lib/logger", () => ({ logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/services/homepage-check", () => ({ checkHomepages: async () => new Map(), MAX_HOMEPAGE_CHECKS: 10 }));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const node = (index: number) => ({
  name: `repo-${index}`, url: `https://github.com/dev/repo-${index}`, description: null, homepageUrl: null, isFork: false, isArchived: false, isTemplate: false,
  isEmpty: false, diskUsage: 10, stargazerCount: 0, forkCount: 0, createdAt: "2025-01-01T00:00:00Z", pushedAt: "2026-01-01T00:00:00Z", primaryLanguage: null,
  licenseInfo: null, defaultBranchRef: { name: "main" }, repositoryTopics: { nodes: [] }, languages: { edges: [] },
});

type Body = { query: string; variables: { first?: number; after?: string } };
type Fail = (kind: string, body: Body, names: string[]) => boolean | "limited";

/** How long GitHub takes, in fake milliseconds. */
type Wait = (kind: string, body: Body, names: string[]) => number;

/** A GitHub with `total` repos that answers 502 whenever `fail` says so. */
function fakeGitHub(total: number, fail: Fail = () => false, wait?: Wait) {
  const calls: Array<{ kind: string; first?: number; repos: number; names: string[]; at: number }> = [];
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as Body;
    const kind = /query (\w+)/.exec(body.query)?.[1] ?? "";
    const names = [...body.query.matchAll(/repository\(owner: \$owner, name: "([^"]+)"\)/g)].map((match) => match[1]);
    calls.push({ kind, first: body.variables.first, repos: names.length, names, at: Date.now() });
    if (wait) {
      const ms = wait(kind, body, names);
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(resolve, ms);
        init.signal?.addEventListener("abort", () => { clearTimeout(timer); reject(new DOMException("aborted", "AbortError")); });
      });
    }
    const failure = fail(kind, body, names);
    if (failure === "limited") return Response.json({ message: "You have exceeded a secondary rate limit" }, { status: 403, headers: { "retry-after": "300" } });
    if (failure) return new Response("bad gateway", { status: 502 });
    const { first = 0, after } = body.variables;
    const start = after ? Number(after) : 0;
    const end = Math.min(total, start + first);
    const page = { totalCount: total, pageInfo: { hasNextPage: end < total, endCursor: String(end) }, nodes: Array.from({ length: end - start }, (_, index) => node(start + index)) };
    if (kind === "Profile") {
      return Response.json({ data: { user: { id: "U1", login: "dev", name: null, bio: null, avatarUrl: "https://a.b/c", url: "https://github.com/dev", createdAt: "2020-01-01T00:00:00Z", followers: { totalCount: 0 }, following: { totalCount: 0 }, repositories: page } } });
    }
    if (kind === "RepoPage") return Response.json({ data: { user: { repositories: page } } });
    if (kind === "Calendar") return Response.json({ data: { user: { contributionsCollection: { contributionCalendar: { weeks: [] } }, pullRequests: { nodes: [] } } } });
    const value = (name: string) => {
      if (kind === "Maintenance") return { releases: { totalCount: 2 }, tags: { totalCount: 1 }, closedIssues: { totalCount: 4 } };
      if (kind === "Trees") return { root: { entries: [{ name: "index.js", type: "blob", object: { byteSize: 900, oid: `${name}-oid` } }] } };
      if (kind === "Samples") return { f0: { text: "export const a = 1;", isBinary: false } };
      const counts = body.query.includes("mine:") ? { all: { totalCount: 9 }, mine: { totalCount: 9 } } : {};
      return { defaultBranchRef: { target: { oid: name, committedDate: "2026-01-01T00:00:00Z", tree: { oid: name, entries: [{ name: "index.js", type: "blob" }] }, ...counts } } };
    };
    return Response.json({ data: Object.fromEntries(names.map((name, index) => [`r${index}`, value(name)])) });
  }));
  return calls;
}

const NONE = { repositories: false, details: [], authorship: [], trees: [], samples: [], maintenance: false };

describe("fetchGitHubProfile", () => {
  it("asks for the last finished run only when tests are still running", async () => {
    const ci = (status: string, conclusion: string | null) => ({ app: { slug: "github-actions" }, status, conclusion, workflowRun: { file: { path: ".github/workflows/ci.yml" } } });
    const base = fakeGitHub(1);
    const inner = globalThis.fetch;
    const pendingQueries: string[] = [];
    const answer = (status: string, conclusion: string | null) => vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      const { query } = JSON.parse(String(init.body)) as Body;
      if (query.startsWith("query PendingRuns")) {
        pendingQueries.push(query);
        const job = { conclusion: "SUCCESS", steps: { nodes: [{ name: "Run npm test", conclusion: "SUCCESS" }] } };
        return Response.json({ data: { r0: { object: { testSuites: { nodes: [{ ...ci("COMPLETED", "SUCCESS"), checkRuns: { nodes: [job] } }] } } } } });
      }
      const response = await inner(url, init);
      if (!query.startsWith("query Details")) return response;
      const body = await response.json();
      const target = body.data.r0.defaultBranchRef.target;
      target.testSuites = { nodes: [{ ...ci(status, conclusion), checkRuns: { nodes: [] } }] };
      target.recent = { nodes: [{ oid: "older", committedDate: "2025-12-31T00:00:00Z", messageHeadline: "work", author: null, checkSuites: { nodes: [ci("COMPLETED", "SUCCESS")] } }] };
      body.data.r0.workflows = { entries: [{ name: "ci.yml", object: { text: "steps:\n  - run: npm test" } }] };
      return Response.json(body);
    });
    answer("IN_PROGRESS", null);
    const running = await fetchGitHubProfile("dev");
    expect(running.profile.repos[0].head?.pendingRuns).toEqual([{ path: ".github/workflows/ci.yml", committedAt: "2025-12-31T00:00:00Z", passingSteps: ["Run npm test"] }]);
    expect(pendingQueries).toHaveLength(1);
    expect(pendingQueries[0]).toContain('object(oid: "older")');
    answer("COMPLETED", "SUCCESS");
    const finished = await fetchGitHubProfile("dev");
    expect(finished.profile.repos[0].head?.pendingRuns).toBeUndefined();
    expect(pendingQueries).toHaveLength(1);
    expect(base.length).toBeGreaterThan(0);
  });

  it("reads up to 100 repos in pages of 50 and reports no gaps", async () => {
    const calls = fakeGitHub(240);
    const { profile } = await fetchGitHubProfile("dev");
    expect(profile.repos).toHaveLength(100);
    expect(profile.publicRepoCount).toBe(240);
    expect(calls.filter((call) => call.kind === "Profile" || call.kind === "RepoPage").map((call) => call.first)).toEqual([50, 50]);
    expect(profile.readGaps).toEqual(NONE);
    expect(profile.repos[0]).toMatchObject({ releases: 2, tags: 1, closedIssues: 4, commitCount: 9 });
  });

  it("falls back to a smaller page at once when the first one gets a 502", async () => {
    const calls = fakeGitHub(30, (kind, body) => kind === "Profile" && body.variables.first === 50);
    const { profile } = await fetchGitHubProfile("dev");
    expect(calls.filter((call) => call.kind === "Profile").map((call) => call.first)).toEqual([50, 20]);
    expect(profile.repos).toHaveLength(30);
    expect(profile.readGaps).toEqual(NONE);
  });

  it("keeps the repos it has when later pages fail, and says so", async () => {
    fakeGitHub(100, (kind) => kind === "RepoPage");
    const { profile } = await fetchGitHubProfile("dev");
    expect(profile.repos).toHaveLength(50);
    expect(profile.readGaps).toEqual({ ...NONE, repositories: true });
  });

  it("isolates one slow repo instead of losing its whole batch's commit counts", async () => {
    fakeGitHub(24, (kind, body, names) => kind === "Details" && body.query.includes("mine:") && names.includes("repo-0"));
    const { profile } = await fetchGitHubProfile("dev");
    expect(profile.readGaps).toEqual({ ...NONE, authorship: ["repo-0"] });
    expect(profile.repos.every((repo) => repo.rootEntries !== null)).toBe(true);
  });

  it("records files and counts that couldn't be read", async () => {
    fakeGitHub(2, (kind) => kind === "Samples" || kind === "Maintenance");
    const { profile } = await fetchGitHubProfile("dev");
    expect(profile.readGaps).toEqual({ ...NONE, samples: ["repo-0", "repo-1"], maintenance: true });
    expect(profile.repos[0].releases).toBeNull();
  });

  it("reads a huge repo's neighbours even when that repo's tree times out", async () => {
    fakeGitHub(6, (kind, _body, names) => kind === "Trees" && names.includes("repo-1"));
    const { profile } = await fetchGitHubProfile("dev");
    expect(profile.readGaps).toEqual({ ...NONE, trees: ["repo-1"] });
  });

  it("sends nothing more once GitHub asks it to back off, and keeps what it read", async () => {
    const calls = fakeGitHub(12, (kind) => (kind === "Trees" ? "limited" : false));
    const { profile } = await fetchGitHubProfile("dev");
    // Only the requests already in flight: each repo is asked for once.
    expect(calls.filter((call) => call.kind === "Trees").flatMap((call) => call.names).sort()).toEqual(profile.repos.map((repo) => repo.name).sort());
    expect(calls.some((call) => call.kind === "Samples")).toBe(false);
    expect(profile.readGaps?.trees).toHaveLength(12);
  });

  it("surfaces a rate limit that hits before any repo was read", async () => {
    fakeGitHub(3, (kind) => (kind === "Profile" ? "limited" : false));
    await expect(fetchGitHubProfile("dev")).rejects.toMatchObject({ code: "GITHUB_RATE_LIMITED", retryAfterSeconds: 300 });
  });

  it("fails rather than scoring names alone when no repo could be inspected", async () => {
    fakeGitHub(3, (kind) => kind === "Details");
    await expect(fetchGitHubProfile("dev")).rejects.toMatchObject({ code: "GITHUB_TIMEOUT" });
  });
});

/** GitHub gives up on a query after about 11 s. */
const GIVES_UP = 11_000;

describe("fetchGitHubProfile when GitHub is slow", () => {
  async function timed(total: number, bad: (kind: string, body: Body, names: string[]) => boolean, slowMs = GIVES_UP, fails = true) {
    vi.useFakeTimers();
    vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(new DOMException("timed out", "TimeoutError")), ms);
      return controller.signal;
    });
    const startedAt = Date.now();
    const calls = fakeGitHub(total, (...call) => fails && bad(...call), (...call) => (bad(...call) ? slowMs : 2_000));
    const fetched = fetchGitHubProfile("dev");
    let finishedAt = 0;
    void fetched.finally(() => { finishedAt = Date.now(); }).catch(() => {});
    await vi.advanceTimersByTimeAsync(60_000);
    return { profile: (await fetched).profile, calls: calls.map((call) => ({ ...call, at: call.at - startedAt })), tookMs: finishedAt - startedAt };
  }

  it("reads everything when one big batch is about to fail", async () => {
    const { profile, tookMs } = await timed(24, (kind, _body, names) => kind === "Details" && names.length === 8 && names.includes("repo-0"));
    expect(profile.readGaps).toEqual(NONE);
    expect(tookMs).toBeLessThan(16_000);
  });

  it("still opens the code files after two slow batches in a row", async () => {
    const { profile, tookMs } = await timed(24, (kind, _body, names) => (kind === "Details" && names.length === 8 && names.includes("repo-0")) || (kind === "Trees" && names.length > 1 && names.includes("repo-0")));
    expect(profile.readGaps).toEqual(NONE);
    expect(profile.repos.filter((repo) => repo.samples)).toHaveLength(12);
    expect(tookMs).toBeLessThan(24_000);
  });

  it("loses only the repo that never loads, and reads the next one's files instead", async () => {
    const { profile, calls } = await timed(24, (kind, _body, names) => kind === "Details" && names.includes("repo-0"));
    expect(profile.readGaps).toEqual({ ...NONE, details: ["repo-0"] });
    expect(profile.repos.filter((repo) => repo.samples).map((repo) => repo.name)).toEqual(Array.from({ length: 12 }, (_, index) => `repo-${index + 1}`));
    // Repos in the other batches didn't wait for it.
    expect(calls.find((call) => call.kind === "Samples")?.at).toBeLessThan(10_000);
  });

  it("reads the files of every repo whose file list is in, even when one list takes past the cutoff", async () => {
    const { profile, calls } = await timed(3, (kind, _body, names) => kind === "Trees" && names.includes("repo-0"), 31_000, false);
    expect(profile.readGaps).toEqual({ ...NONE, trees: ["repo-0"] });
    expect(calls.filter((call) => call.kind === "Samples").flatMap((call) => call.names).sort()).toEqual(["repo-1", "repo-2"]);
  });

  it("keeps a slow answer that arrives before the smaller requests, and cancels those", async () => {
    const { profile, calls } = await timed(24, (kind, _body, names) => kind === "Details" && names.includes("repo-0"), 7_000, false);
    expect(profile.readGaps).toEqual(NONE);
    expect(calls.filter((call) => call.kind === "Details").some((call) => call.names.length === 1)).toBe(false);
  });

  it("sends nothing extra while GitHub answers in time", async () => {
    const { calls } = await timed(24, () => false);
    expect(calls.filter((call) => call.kind === "Details")).toHaveLength(3);
    expect(calls.filter((call) => call.kind === "Trees").flatMap((call) => call.names)).toHaveLength(12);
  });
});
