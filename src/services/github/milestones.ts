import { pickMoment } from "@/lib/commit-moment";
import { AppError } from "@/lib/errors";
import { type CommitMoment, declares, isTestFile, type Manifest, MANIFESTS, manifestsFor, type MilestoneEvent, type RepoMilestones, type RepoWant, techRule } from "@/lib/milestones";
import type { MomentWant } from "@/lib/origin-story";
import { type CommitFile, getCommit, getFilePaths, githubGraphQL, type GitHubRequestOptions } from "./client";

/**
 * Finds when milestones happened, from each file's commit history:
 *   - packages: the first version of the manifest that lists them;
 *   - config files: the commit that added the file;
 *   - CI: the first commit with a workflow file;
 *   - tests: the first commit with a test file in a folder that has tests now.
 * A commit that only moved the file is followed to the old path. What the
 * history can't settle is null, never a guess.
 *
 * Never select `authoredDate` next to `author { date }`: GitHub then returns
 * both in UTC, and the author's own calendar day is lost.
 */

/** GitHub requests for one profile. What doesn't fit is read on a later visit. */
export const MAX_MILESTONE_REQUESTS = 40;
const BATCH = 4;
const PARALLEL_BATCHES = 3;
const PAGE = 100;
const MAX_TEST_PLACES = 24;
const MAX_LISTINGS = 30;
const MAX_MOVES = 2;
const TIMEOUT_MS = 12_000;
const WORKFLOWS = ".github/workflows";
const WORKFLOW_FILE = /\.ya?ml$/i;

export interface RepoLookup {
  repo: string;
  events: RepoMilestones;
  /** Keys whose read failed (timeout, rate limit, request cap): worth another try later. */
  failed: string[];
}

interface Listing {
  entries?: Array<{ name: string; object?: { text?: string | null } | null }> | null;
}

interface CommitNode {
  oid: string;
  author: { date: string | null; user: { login: string } | null } | null;
  parents: { totalCount: number };
  file?: { object: ({ text?: string | null } & Listing) | null } | null;
}

interface HistoryNode {
  totalCount: number;
  nodes: CommitNode[];
}

/** One path's commits, oldest first. `complete` is false when commits in the middle weren't read. */
interface History {
  commits: CommitNode[];
  complete: boolean;
}

interface PathRead {
  repo: string;
  path: string;
  /** What to read of the file at each commit. */
  content: "text" | "listing" | "listing-text" | null;
}

const CONTENT = {
  text: "{ object { ... on Blob { text } } }",
  listing: "{ object { ... on Tree { entries { name } } } }",
  "listing-text": "{ object { ... on Tree { entries { name object { ... on Blob { text } } } } } }",
};

const quote = (value: string) => JSON.stringify(value);
const time = (commit: CommitNode) => Date.parse(commit.author?.date ?? "") || Number.POSITIVE_INFINITY;
const earliest = (commits: CommitNode[]): CommitNode | null => commits.reduce<CommitNode | null>((best, commit) => (best === null || time(commit) < time(best) ? commit : best), null);

function chunk<T>(items: T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, (index + 1) * size));
}

/** The event, or null when the commit is someone else's or its clock makes no sense. */
function toEvent(owner: string, commit: CommitNode | null): MilestoneEvent | null {
  const date = commit?.author?.date?.slice(0, 10);
  if (!commit || !date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date < "2005-04-07") return null;
  const author = commit.author?.user?.login;
  if (author && author.toLowerCase() !== owner.toLowerCase()) return null;
  return { date, commit: commit.oid };
}

/** An answer GitHub gave; a missing one is a failed read, not "never happened". */
function answered<T>(answers: Map<string, T>, key: string): T {
  if (!answers.has(key)) throw new AppError("GitHub API request failed", 502, "GITHUB_API_ERROR");
  return answers.get(key) as T;
}

class Lookup {
  private left: number;
  private readonly options: GitHubRequestOptions;
  private readonly commitFiles = new Map<string, Promise<CommitFile[]>>();

  constructor(private readonly owner: string, signal: AbortSignal | undefined, maxRequests: number) {
    this.left = maxRequests;
    this.options = { signal, retry: false, backOff: { error: null } };
  }

  /** Every request goes through here, so the cap can't be passed. */
  private request<T>(send: (options: GitHubRequestOptions) => Promise<T>): Promise<T> {
    if (this.left <= 0) return Promise.reject(new AppError("Too many history lookups for one profile", 503, "GITHUB_API_ERROR"));
    this.left -= 1;
    return send(this.options);
  }

  private async query<T>(name: string, fields: Map<string, string[]>): Promise<Map<string, T>> {
    const repos = [...fields];
    const { data } = await this.request((options) =>
      githubGraphQL<Record<string, T | null>>(
        `query ${name}($owner: String!) {\n${repos.map(([repo, parts], index) => `r${index}: repository(owner: $owner, name: ${quote(repo)}) { ${parts.join("\n")} }`).join("\n")}\n}`,
        { owner: this.owner },
        TIMEOUT_MS,
        options,
      ),
    );
    return new Map(repos.flatMap(([repo], index) => (data[`r${index}`] ? [[repo, data[`r${index}`] as T] as const] : [])));
  }

  /** Each path's history. Paths GitHub didn't answer are missing. */
  private async histories(reads: PathRead[]): Promise<{ found: Map<string, History> }> {
    if (reads.length === 0) return { found: new Map() };
    const field = (read: PathRead, alias: string, after = "") =>
      `${alias}: history(path: ${quote(read.path)}, first: ${PAGE}${after}) { totalCount nodes { oid author { date user { login } } parents(first: 1) { totalCount } ${read.content ? `file(path: ${quote(read.path)}) ${CONTENT[read.content]}` : ""} } }`;
    type Answer = { defaultBranchRef: { target: ({ oid: string } & Record<string, HistoryNode | null | string>) | null } | null };
    const ask = async (name: string, wanted: Array<{ read: PathRead; after?: string }>) => {
      const fields = new Map<string, string[]>();
      wanted.forEach(({ read, after }, index) => fields.set(read.repo, [...(fields.get(read.repo) ?? []), field(read, `h${index}`, after)]));
      const answers = await this.query<Answer>(name, new Map([...fields].map(([repo, parts]) => [repo, [`defaultBranchRef { target { ... on Commit { oid ${parts.join("\n")} } } }`]])));
      return { answers, pages: wanted.map(({ read }, index) => (answers.get(read.repo)?.defaultBranchRef?.target?.[`h${index}`] ?? null) as HistoryNode | null) };
    };

    const { answers, pages } = await ask("MilestoneHistory", reads.map((read) => ({ read })));
    const found = new Map<string, History>();
    const long: Array<{ read: PathRead; after: string; newest: HistoryNode }> = [];
    reads.forEach((read, index) => {
      const page = pages[index];
      const head = answers.get(read.repo)?.defaultBranchRef?.target?.oid;
      if (!page) return;
      // GitHub pages newest first; a cursor is the head commit and a position, so the oldest page is one jump away.
      if (page.totalCount > PAGE && head) long.push({ read, after: `, after: ${quote(`${head} ${page.totalCount - PAGE - 1}`)}`, newest: page });
      else found.set(`${read.repo}:${read.path}`, { commits: [...page.nodes].reverse(), complete: true });
    });
    if (long.length > 0) {
      const oldest = await ask("MilestoneOldest", long);
      long.forEach(({ read, newest }, index) => {
        const page = oldest.pages[index];
        if (!page) return;
        const complete = newest.totalCount <= PAGE * 2;
        const seen = new Set(page.nodes.map((node) => node.oid));
        found.set(`${read.repo}:${read.path}`, { commits: [...(complete ? newest.nodes.filter((node) => !seen.has(node.oid)) : []), ...page.nodes].reverse(), complete });
      });
    }
    return { found };
  }

  /** The old path when a commit only moved `path` (a file, or a folder's test files); null when it really added it. */
  private async movedFrom(repo: string, commit: CommitNode, path: string, folder: boolean): Promise<string | null | "unclear"> {
    if (commit.parents.totalCount === 0) return null;
    const key = `${repo}:${commit.oid}`;
    const read = this.commitFiles.get(key) ?? this.request((options) => getCommit(this.owner, repo, commit.oid, options)).then(({ files }) => files);
    this.commitFiles.set(key, read);
    const files = (await read).filter((file) =>
      folder ? file.filename.startsWith(`${path}/`) && !file.filename.slice(path.length + 1).includes("/") && isTestFile(file.filename) : file.filename === path,
    );
    if (files.length === 0) return "unclear";
    const moved = files.every((file) => file.status === "renamed" && file.previous_filename);
    if (!moved) return null;
    const previous = files[0].previous_filename!;
    return folder ? previous.split("/").slice(0, -1).join("/") || "unclear" : previous;
  }

  /** The first commit in a file's history that passes `matches`, followed through moves. */
  private async firstCommit(repo: string, read: PathRead, history: History, matches: (commit: CommitNode) => boolean, moves = 0): Promise<CommitNode | null> {
    const index = history.commits.findIndex(matches);
    if (index < 0) return null;
    const commit = history.commits[index];
    if (index > 0 || read.path === WORKFLOWS) return commit;
    const from = await this.movedFrom(repo, commit, read.path, false);
    if (from === null) return commit;
    if (from === "unclear" || moves >= MAX_MOVES) return null;
    const older = { ...read, path: from };
    const next = (await this.histories([older])).found.get(`${repo}:${from}`);
    return next ? this.firstCommit(repo, older, next, matches, moves + 1) : null;
  }

  /**
   * Each repo's first commit with a test file in one of its places (folders,
   * or single files at the root). Repos GitHub didn't fully answer for are
   * missing: an unread place could hold an earlier test.
   */
  private async firstTests(repos: Array<{ repo: string; places: string[] }>, moves = 0): Promise<Map<string, CommitNode | null>> {
    const result = new Map<string, CommitNode | null>();
    if (repos.length === 0) return result;
    const { found } = await this.histories(repos.flatMap(({ repo, places }) => places.map((path) => ({ repo, path, content: null }))));
    const candidates = new Map<string, Array<{ path: string; commit: CommitNode }>>();
    for (const { repo, places } of repos) {
      const histories = places.flatMap((path) => { const history = found.get(`${repo}:${path}`); return history ? [{ path, history }] : []; });
      if (histories.length < places.length) continue;
      const commits = histories.flatMap(({ path, history }) => history.commits.map((commit) => ({ path, commit }))).sort((a, b) => time(a.commit) - time(b.commit)).slice(0, MAX_LISTINGS);
      if (commits.length > 0) candidates.set(repo, commits);
      else result.set(repo, null);
    }
    if (candidates.size === 0) return result;
    const listings = await this.query<Record<string, (Listing & { __typename: string }) | null>>(
      "MilestoneTests",
      new Map([...candidates].map(([repo, commits]) => [repo, commits.map(({ path, commit }, index) => `l${index}: object(expression: ${quote(`${commit.oid}:${path}`)}) { __typename ... on Tree { entries { name } } }`)])),
    );
    await Promise.all([...candidates].map(async ([repo, commits]) => {
      const objects = listings.get(repo);
      if (!objects) return;
      const winner = commits.find(({ path }, index) => {
        const object = objects[`l${index}`];
        return object?.__typename === "Blob" || (object?.entries ?? []).some((entry) => isTestFile(`${path}/${entry.name}`));
      });
      if (!winner) return void result.set(repo, null);
      try {
        const from = await this.movedFrom(repo, winner.commit, winner.path, !isTestFile(winner.path));
        if (from === null) result.set(repo, winner.commit);
        else if (from === "unclear" || moves >= MAX_MOVES) result.set(repo, null);
        else {
          const older = await this.firstTests([{ repo, places: [from] }], moves + 1);
          if (older.has(repo)) result.set(repo, older.get(repo)!);
        }
      } catch {
        // Left out: worth another try later.
      }
    }));
    return result;
  }

  /** Where each repo's tests are; an empty list when that can't be told. Repos GitHub didn't answer for are missing. */
  private async places(repos: string[]): Promise<Map<string, string[]>> {
    const answers = await Promise.all(repos.map(async (repo) => {
      try {
        const places = testPlaces((await this.request((options) => getFilePaths(this.owner, repo, options))) ?? []);
        return [[repo, places.length <= MAX_TEST_PLACES ? places : []] as const];
      } catch {
        return [];
      }
    }));
    return new Map(answers.flat());
  }

  async batch(wants: RepoWant[]): Promise<RepoLookup[]> {
    const reads = wants.flatMap(({ repo, keys }): PathRead[] => {
      const rules = keys.flatMap((key) => techRule(key) ?? []);
      const manifests = new Set(rules.flatMap(manifestsFor));
      const files = new Set(rules.flatMap((rule) => (rule.files ?? []).filter((name) => !name.startsWith("*"))));
      const workflowText = rules.some((rule) => rule.workflow);
      return [
        ...MANIFESTS.filter((path) => manifests.has(path)).map((path) => ({ repo, path, content: "text" as const })),
        ...[...files].map((path) => ({ repo, path, content: null })),
        ...(workflowText || keys.includes("ci") ? [{ repo, path: WORKFLOWS, content: workflowText ? ("listing-text" as const) : ("listing" as const) }] : []),
      ];
    });
    const [{ found }, tests] = await Promise.all([
      this.histories(reads).catch(() => ({ found: new Map<string, History>() })),
      this.places(wants.filter((want) => want.keys.includes("tests")).map((want) => want.repo)).then(async (places) => {
        const readable = [...places].flatMap(([repo, list]) => (list.length > 0 ? [{ repo, places: list }] : []));
        const dates = await this.firstTests(readable).catch(() => new Map<string, CommitNode | null>());
        for (const [repo, list] of places) if (list.length === 0) dates.set(repo, null);
        return dates;
      }),
    ]);

    return Promise.all(wants.map(async ({ repo, keys }) => {
      const lookup: RepoLookup = { repo, events: {}, failed: [] };
      await Promise.all(keys.map(async (key) => {
        try {
          lookup.events[key] = toEvent(this.owner, key === "tests" ? answered(tests, repo) : await this.find(repo, key, found));
        } catch {
          lookup.failed.push(key);
        }
      }));
      lookup.failed.sort();
      return lookup;
    }));
  }

  private async find(repo: string, key: string, found: Map<string, History>): Promise<CommitNode | null> {
    const history = (path: string) => answered(found, `${repo}:${path}`);
    const first = (path: string, matches: (commit: CommitNode) => boolean) => this.firstCommit(repo, { repo, path, content: MANIFESTS.includes(path as Manifest) ? "text" : null }, history(path), matches);
    const workflow = (matches: (entry: NonNullable<Listing["entries"]>[number]) => boolean) =>
      first(WORKFLOWS, (commit) => (commit.file?.object?.entries ?? []).some((entry) => WORKFLOW_FILE.test(entry.name) && matches(entry)));
    if (key === "ci") return workflow(() => true);

    const rule = techRule(key);
    if (!rule) return null;
    const commits = async (paths: string[], matches: (path: string) => (commit: CommitNode) => boolean) =>
      earliest((await Promise.all(paths.map((path) => first(path, matches(path))))).filter((commit) => commit !== null));
    const declared = await commits(manifestsFor(rule), (path) => (commit) => declares(rule, path as Manifest, commit.file?.object?.text ?? ""));
    if (declared) return declared;
    const configured = await commits((rule.files ?? []).filter((name) => !name.startsWith("*")), () => () => true);
    if (configured || !rule.workflow) return configured;
    return workflow((entry) => rule.workflow!.some((pattern) => pattern.test(entry.object?.text ?? "")));
  }
}

/** Where a repo's test files are now: their folders, plus single test files at the root. */
export function testPlaces(paths: string[]): string[] {
  return [...new Set(paths.filter(isTestFile).map((path) => path.split("/").slice(0, -1).join("/") || path))].sort();
}

/** Looks up every wanted date, a few repos per request. Never throws: what fails is listed per repo. */
export async function fetchMilestones(owner: string, wants: RepoWant[], { signal, maxRequests = MAX_MILESTONE_REQUESTS, onRepo }: { signal?: AbortSignal; maxRequests?: number; onRepo?: (lookup: RepoLookup) => void } = {}): Promise<RepoLookup[]> {
  const lookup = new Lookup(owner, signal, maxRequests);
  const results: RepoLookup[] = [];
  const queue = chunk(wants, BATCH);
  const worker = async () => {
    for (let batch = queue.shift(); batch; batch = queue.shift()) {
      const failed = batch.map((want) => ({ repo: want.repo, events: {}, failed: [...want.keys].sort() }));
      for (const result of await lookup.batch(batch).catch(() => failed)) {
        results.push(result);
        onRepo?.(result);
      }
    }
  };
  await Promise.all(Array.from({ length: PARALLEL_BATCHES }, worker));
  return results;
}

/** Commits whose message and lines are read for one profile, one request each. */
export const MAX_MOMENT_REQUESTS = 24;
const PARALLEL_MOMENTS = 4;

/** Reads the commits the story shows. Never throws: a commit GitHub didn't return gives null. */
export async function fetchMoments(owner: string, wants: MomentWant[], { signal }: { signal?: AbortSignal } = {}): Promise<Array<{ want: MomentWant; moment: CommitMoment | null }>> {
  const options: GitHubRequestOptions = { signal, retry: false, backOff: { error: null } };
  const reads = new Map<string, ReturnType<typeof getCommit>>();
  const queue = wants.slice(0, MAX_MOMENT_REQUESTS);
  const results: Array<{ want: MomentWant; moment: CommitMoment | null }> = [];
  const worker = async () => {
    for (let want = queue.shift(); want; want = queue.shift()) {
      const id = `${want.repo}:${want.commit}`;
      const read = reads.get(id) ?? getCommit(owner, want.repo, want.commit, options);
      reads.set(id, read);
      const commit = await read.catch(() => null);
      results.push({ want, moment: commit && pickMoment(want.keys, commit.message, commit.files) });
    }
  };
  await Promise.all(Array.from({ length: PARALLEL_MOMENTS }, worker));
  return results;
}
