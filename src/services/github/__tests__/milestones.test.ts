import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchMilestones, fetchMoments, testPlaces } from "../milestones";

vi.mock("@/lib/env", () => ({ getGitHubEnv: () => ({ GITHUB_TOKEN: "test-token" }) }));
vi.mock("@/lib/logger", () => ({ logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } }));
afterEach(() => vi.unstubAllGlobals());

interface FakeCommit {
  id: string;
  date: string;
  by?: string;
  /** Files after this commit: path → text. */
  files: Record<string, string>;
  renamed?: Record<string, string>;
}

const sha = (id: string) => id.padEnd(40, "0");

/** A GitHub over in-memory repos (commits oldest first), answering the queries the lookup sends. */
function fakeGitHub(repos: Record<string, FakeCommit[]>, fail: (url: string, body: string) => number | null = () => null, truncated = false) {
  const calls: string[] = [];
  const under = (files: Record<string, string>, path: string) => Object.keys(files).filter((file) => file === path || file.startsWith(`${path}/`));
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    const body = init.body ? (JSON.parse(String(init.body)) as { query: string }).query : "";
    calls.push(body || url);
    const status = fail(url, body);
    if (status) return new Response("{}", { status, headers: status === 403 ? { "retry-after": "60" } : {} });
    const rest = /\/repos\/dev\/([^/]+)\/(git\/trees|commits)\/(\w+)/.exec(url);
    if (rest) {
      const commits = repos[rest[1]];
      if (rest[2] === "git/trees") return Response.json({ truncated, tree: Object.keys(commits.at(-1)!.files).map((path) => ({ path, type: "blob" })) });
      const index = commits.findIndex((commit) => sha(commit.id) === rest[3]);
      const before = commits[index - 1]?.files ?? {};
      return Response.json({ files: Object.keys(commits[index].files).filter((path) => before[path] !== commits[index].files[path]).map((filename) => { const from = commits[index].renamed?.[filename]; return from ? { filename, status: "renamed", previous_filename: from } : { filename, status: before[filename] === undefined ? "added" : "modified" }; }) });
    }
    const data: Record<string, unknown> = {};
    for (const match of body.matchAll(/(r\d+): repository\(owner: \$owner, name: "([^"]+)"\) \{([\s\S]*?)(?=\nr\d+: repository|\n\}$)/g)) {
      const commits = repos[match[2]];
      const target: Record<string, unknown> = { oid: sha(commits.at(-1)!.id) };
      const node: Record<string, unknown> = { defaultBranchRef: { target } };
      for (const field of match[3].matchAll(/(h\d+): history\(path: "([^"]+)", first: 100(?:, after: "\w+ (\d+)")?\)/g)) {
        const path = field[2];
        const touched = commits.filter((commit, index) => JSON.stringify(under(commit.files, path).map((file) => commit.files[file])) !== JSON.stringify(under(commits[index - 1]?.files ?? {}, path).map((file) => commits[index - 1].files[file]))).reverse();
        const start = field[3] === undefined ? 0 : Number(field[3]) + 1;
        target[field[1]] = {
          totalCount: touched.length,
          nodes: touched.slice(start, start + 100).map((commit) => ({
            oid: sha(commit.id), author: { date: commit.date, user: { login: commit.by ?? "Dev" } }, parents: { totalCount: commits[0] === commit ? 0 : 1 },
            file: { object: path in commit.files ? { text: commit.files[path] } : { entries: under(commit.files, path).map((file) => ({ name: file.slice(path.length + 1).split("/")[0], object: { text: commit.files[file] } })) } },
          })),
        };
      }
      for (const field of match[3].matchAll(/(l\d+): object\(expression: "(\w+):([^"]+)"\)/g)) {
        const commit = commits.find((item) => sha(item.id) === field[2])!;
        node[field[1]] = field[3] in commit.files ? { __typename: "Blob" } : { __typename: "Tree", entries: under(commit.files, field[3]).map((file) => ({ name: file.slice(field[3].length + 1).split("/")[0] })) };
      }
      data[match[1]] = node;
    }
    return Response.json({ data });
  }));
  return calls;
}

const pkg = (...names: string[]) => JSON.stringify({ dependencies: Object.fromEntries(names.map((name) => [name, "1"])) });
const events = async (repo: string, keys: string[], options = {}) => (await fetchMilestones("dev", [{ repo, keys }], options))[0];

describe("fetchMilestones", () => {
  it("dates a package from the commit that added it, on the author's own calendar day", async () => {
    fakeGitHub({ app: [
      { id: "a1", date: "2026-06-22T18:13:59+05:30", files: { "package.json": pkg("react") } },
      // 18:52 UTC on the 16th, but already the 17th for the author.
      { id: "b2", date: "2026-10-17T00:22:05+05:30", files: { "package.json": pkg("react", "@playwright/test") } },
    ] });
    expect((await events("app", ["tech:React", "tech:Playwright"])).events).toEqual({
      "tech:React": { date: "2026-06-22", commit: sha("a1") },
      "tech:Playwright": { date: "2026-10-17", commit: sha("b2") },
    });
  });

  it("finds the first version in a manifest changed more than 100 times, and admits what it couldn't read", async () => {
    const commits = Array.from({ length: 250 }, (_, index) => ({
      id: `c${index}`, date: `2026-${index < 150 ? "01" : "02"}-10T10:00:00Z`,
      files: { "package.json": JSON.stringify({ version: index, dependencies: { ...(index >= 3 ? { react: "1" } : {}), ...(index >= 120 ? { vitest: "1" } : {}) } }) },
    }));
    fakeGitHub({ app: commits });
    expect((await events("app", ["tech:React", "tech:Vitest"])).events).toEqual({ "tech:React": { date: "2026-01-10", commit: sha("c3") }, "tech:Vitest": null });
  });

  it("dates tests from the first test file, not the first file in the folder, in any of its places", async () => {
    const calls = fakeGitHub({ app: [
      { id: "a1", date: "2026-01-01T10:00:00Z", files: { "tests/stub.h": "x" } },
      { id: "b2", date: "2026-02-01T10:00:00Z", files: { "tests/stub.h": "x", "zzz/deep/er/still/__tests__/a.test.ts": "x" } },
      { id: "c3", date: "2026-03-01T10:00:00Z", files: { "tests/stub.h": "x", "zzz/deep/er/still/__tests__/a.test.ts": "x", "tests/test_b.py": "x" } },
    ] });
    expect((await events("app", ["tests"])).events.tests).toEqual({ date: "2026-02-01", commit: sha("b2") });
    expect(calls.join()).not.toContain("authoredDate");
  });

  it("follows a file that was only moved to where it was added", async () => {
    fakeGitHub({ app: [
      { id: "a1", date: "2026-01-01T10:00:00Z", files: { "web/package.json": pkg("react"), "old/a.test.ts": "x" } },
      { id: "b2", date: "2026-05-01T10:00:00Z", files: { "package.json": pkg("react"), "src/a.test.ts": "x" }, renamed: { "package.json": "web/package.json", "src/a.test.ts": "old/a.test.ts" } },
    ] });
    expect((await events("app", ["tech:React", "tests"])).events).toEqual({ "tech:React": { date: "2026-01-01", commit: sha("a1") }, tests: { date: "2026-01-01", commit: sha("a1") } });
  });

  it("dates CI from the first workflow file", async () => {
    fakeGitHub({ app: [
      { id: "a1", date: "2026-01-01T10:00:00Z", files: { ".github/workflows/README.md": "x" } },
      { id: "b2", date: "2026-02-01T10:00:00Z", files: { ".github/workflows/README.md": "x", ".github/workflows/ci.yml": "run: npm test" } },
    ] });
    expect((await events("app", ["ci"])).events.ci).toEqual({ date: "2026-02-01", commit: sha("b2") });
  });

  it("gives no date for someone else's commit, an impossible clock or a cut-off file list", async () => {
    fakeGitHub({ app: [{ id: "a1", date: "2026-01-01T10:00:00Z", by: "someone-else", files: { "package.json": pkg("react") } }], clock: [{ id: "a1", date: "1970-01-01T00:00:00Z", files: { "package.json": pkg("react"), "a.test.ts": "x" } }] }, () => null, true);
    expect((await events("app", ["tech:React"])).events).toEqual({ "tech:React": null });
    expect((await events("clock", ["tech:React", "tests"])).events).toEqual({ "tech:React": null, tests: null });
  });

  it("reports a rate limit as failed, sends nothing more, and never throws", async () => {
    const calls = fakeGitHub({ app: [] }, () => 403);
    const wants = Array.from({ length: 20 }, (_, index) => ({ repo: `app-${index}`, keys: ["tech:React"] }));
    const results = await fetchMilestones("dev", wants);
    expect(results).toHaveLength(20);
    expect(results.every((result) => result.failed.length === 1 && Object.keys(result.events).length === 0)).toBe(true);
    // Only the requests already under way when GitHub said stop.
    expect(calls.length).toBeLessThanOrEqual(3);
  });

  it("never passes the request cap, and lists what it left out", async () => {
    const repos = Object.fromEntries(Array.from({ length: 24 }, (_, index) => [`app-${index}`, [{ id: "a1", date: "2026-01-01T10:00:00Z", files: { "package.json": pkg("react"), "a.test.ts": "x" } }]]));
    const calls = fakeGitHub(repos);
    const results = await fetchMilestones("dev", Object.keys(repos).map((repo) => ({ repo, keys: ["tech:React", "tests"] })), { maxRequests: 6 });
    expect(calls).toHaveLength(6);
    expect(results).toHaveLength(24);
    expect(results.some((result) => result.failed.length > 0)).toBe(true);
  });
});

describe("fetchMoments", () => {
  const want = (commit: string, keys = ["tests"]) => ({ repo: "app", commit: sha(commit), keys });

  it("reads each commit once, and gives null for one GitHub didn't return", async () => {
    const fetch = vi.fn(async (url: string) => url.includes(sha("b2")) ? new Response("{}", { status: 404 }) : Response.json({ commit: { message: "add tests\n\nbody" }, files: [{ filename: "a.test.ts", status: "added", patch: '@@ -0,0 +1,4 @@\n+it("a", () => {\n+  run();\n+  check();\n+});' }] }));
    vi.stubGlobal("fetch", fetch);
    const results = await fetchMoments("dev", [want("a1"), want("a1", ["tech:Vitest"]), want("b2")]);
    expect(fetch).toHaveBeenCalledTimes(2);
    const of = (commit: string, key: string) => results.find((item) => item.want.commit === sha(commit) && item.want.keys[0] === key)!.moment;
    expect(of("a1", "tests")).toMatchObject({ message: "add tests", snippet: { path: "a.test.ts" } });
    expect(of("a1", "tech:Vitest")).toEqual({ message: "add tests", snippet: null });
    expect(of("b2", "tests")).toBeNull();
  });
});

describe("testPlaces", () => {
  it("lists test folders and root files, without helpers or dependencies", () => {
    expect(testPlaces(["tests/conftest.py", "tests/test_a.py", "src/a/b.spec.ts", "node_modules/x/y.test.js", "test_root.py"])).toEqual(["src/a", "test_root.py", "tests"]);
  });
});
