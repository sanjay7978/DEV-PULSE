import { AppError } from "@/lib/errors";
import { LIFESPAN_DAYS, type ContributionDay, type MergedPullRequest, type ProfileInput, type RecentCommit, type RepoFiles, type ReadGaps, type RepoInput, type RootEntry, type PendingRun, type TreeFile } from "@/engine";
import { testWorkflowPaths } from "@/engine/evidence";
import { getAccountType, githubGraphQL, isRateLimited, isTransient, orSmaller, type GitHubRequestOptions } from "./client";
import { fetchAllSamples, fetchAllTrees, MAX_PROOF_REPOS, proofRepos, samplePicks } from "./proof-sample";
import { checkHomepages, MAX_HOMEPAGE_CHECKS } from "@/services/homepage-check";
import { logger } from "@/lib/logger";

/**
 * Fetches everything the engine needs in about 15 small GraphQL requests, in
 * four rounds:
 *   1. (parallel) the profile with up to 100 owned repos, in pages of 50 (one
 *      query for 100 gets a 502 on established accounts), smaller pages if
 *      that fails; and the contribution calendar;
 *   2. (three parallel batches) for the most relevant repos: root file
 *      listing, README, manifests, workflows, total vs. authored commits,
 *      and the latest 20 default-branch commits with their GitHub Actions
 *      result. Paths that don't exist simply resolve to null. A batch that
 *      fails or is slow is split before giving up on its commit counts. Releases, tags
 *      and closed issues come in one more parallel request;
 *      If a repo's tests are still running on its newest commit, one more
 *      small request reads the last finished run instead;
 *   3. the trees of the top repos (proof-sample.ts);
 *   4. the test and source files chosen from those trees.
 * Rounds 3–4 start for each batch as soon as its details are in, so one slow
 * batch doesn't hold up the others. Homepage URLs are checked in parallel with
 * rounds 2–4 (not GitHub). If
 * round 3 or 4 fails, the engine gives the name-based evidence half credit.
 * Whatever couldn't be read is listed in `ProfileInput.readGaps`.
 * The REST version needed ~120 rate-limited calls plus ~300 raw fetches.
 */

const MAX_DETAILED_REPOS = 24;
const DETAIL_BATCHES = 3;
/** A slow batch is halved; one this small is read one repo per request. */
const SPLIT_TO_SINGLES = 4;
/** For one repo without commit counts, after it was already slow three times: leaves time to read another repo's files instead. */
const LAST_TRY_TIMEOUT_MS = 6_000;
const MAX_FILE_CHARS = 100_000;

/** Repos read per profile, most recently pushed first. */
const MAX_REPOS = 100;
const REPO_PAGE = 50;
const SMALL_REPO_PAGE = 20;
/** Stop asking for more repos after this long, so the files still get read. */
const REPO_PAGES_DEADLINE_MS = 15_000;
/** A page that needs longer than this is about to fail: ask for a smaller one instead. */
const REPO_PAGE_TIMEOUT_MS = 12_000;

const REPO_PAGE_FIELDS = `
        totalCount
        pageInfo { hasNextPage endCursor }
        nodes {
          name
          url
          description
          homepageUrl
          isFork
          isArchived
          isTemplate
          isEmpty
          diskUsage
          stargazerCount
          forkCount
          createdAt
          pushedAt
          primaryLanguage { name }
          licenseInfo { spdxId name }
          defaultBranchRef { name }
          usesCustomOpenGraphImage
          openGraphImageUrl
          repositoryTopics(first: 10) { nodes { topic { name } } }
          languages(first: 10, orderBy: { field: SIZE, direction: DESC }) { edges { size node { name } } }
        }`;
const REPO_ORDER = "ownerAffiliations: OWNER, privacy: PUBLIC, orderBy: { field: PUSHED_AT, direction: DESC }";

const PROFILE_QUERY = /* GraphQL */ `
  query Profile($login: String!, $first: Int!) {
    user(login: $login) {
      id
      login
      name
      bio
      avatarUrl
      url
      createdAt
      followers { totalCount }
      following { totalCount }
      repositories(first: $first, ${REPO_ORDER}) {${REPO_PAGE_FIELDS}
      }
    }
    rateLimit { cost remaining resetAt }
  }
`;

const REPO_PAGE_QUERY = /* GraphQL */ `
  query RepoPage($login: String!, $first: Int!, $after: String!) {
    rateLimit { cost }
    user(login: $login) {
      repositories(first: $first, after: $after, ${REPO_ORDER}) {${REPO_PAGE_FIELDS}
      }
    }
  }
`;

/** Merged pull requests read per profile (newest first). */
const MAX_MERGED_PRS = 50;

const CALENDAR_QUERY = /* GraphQL */ `
  query Calendar($login: String!) {
    rateLimit { cost }
    user(login: $login) {
      contributionsCollection {
        contributionCalendar { weeks { contributionDays { date contributionCount } } }
      }
      pullRequests(states: MERGED, first: ${MAX_MERGED_PRS}, orderBy: { field: CREATED_AT, direction: DESC }) {
        nodes { mergedAt mergedBy { login } repository { nameWithOwner stargazerCount isPrivate owner { login } } }
      }
    }
  }
`;

interface PullRequestNode {
  mergedAt: string | null;
  mergedBy: { login: string } | null;
  repository: { nameWithOwner: string; stargazerCount: number; isPrivate: boolean; owner: { login: string } } | null;
}

interface CalendarQuery {
  user: {
    contributionsCollection: {
      contributionCalendar: { weeks: Array<{ contributionDays: Array<{ date: string; contributionCount: number }> }> };
    } | null;
    pullRequests?: { nodes: Array<PullRequestNode | null> } | null;
  } | null;
}

function toMergedPullRequests(nodes: Array<PullRequestNode | null> | undefined): MergedPullRequest[] | null {
  if (!nodes) return null;
  return nodes.flatMap((node) =>
    node?.repository && node.mergedAt && !node.repository.isPrivate
      ? [{ repo: node.repository.nameWithOwner, owner: node.repository.owner.login, stars: node.repository.stargazerCount, mergedAt: node.mergedAt, mergedBy: node.mergedBy?.login ?? null }]
      : [],
  );
}

interface RepoPage {
  totalCount: number;
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
  nodes: Array<RepoNode | null>;
}

interface ProfileQuery {
  user: {
    id: string;
    login: string;
    name: string | null;
    bio: string | null;
    avatarUrl: string;
    url: string;
    createdAt: string;
    followers: { totalCount: number };
    following: { totalCount: number };
    repositories: RepoPage;
  } | null;
  rateLimit: { cost: number; remaining: number; resetAt: string } | null;
}

interface RepoNode {
  name: string;
  url: string;
  description: string | null;
  homepageUrl: string | null;
  isFork: boolean;
  isArchived: boolean;
  isTemplate: boolean;
  isEmpty: boolean;
  diskUsage: number | null;
  stargazerCount: number;
  forkCount: number;
  createdAt: string;
  pushedAt: string | null;
  primaryLanguage: { name: string } | null;
  licenseInfo: { spdxId: string | null; name: string } | null;
  defaultBranchRef?: { name: string } | null;
  usesCustomOpenGraphImage?: boolean;
  openGraphImageUrl?: string;
  repositoryTopics: { nodes: Array<{ topic: { name: string } } | null> };
  languages: { edges: Array<{ size: number; node: { name: string } } | null> } | null;
}

interface MaintenanceNode {
  releases: { totalCount: number } | null;
  tags: { totalCount: number } | null;
  closedIssues: { totalCount: number } | null;
}

interface BlobNode {
  text?: string | null;
}

interface HeadTestSuites {
  nodes: Array<{
    app: { slug: string } | null;
    conclusion: string | null;
    status?: string;
    workflowRun: { file: { path: string } | null } | null;
    checkRuns: {
      nodes: Array<{
        conclusion: string | null;
        steps: { nodes: Array<{ name: string; conclusion: string | null } | null> | null } | null;
      } | null> | null;
    } | null;
  } | null> | null;
}

interface DetailNode {
  readmeMd?: BlobNode | null;
  readmeLower?: BlobNode | null;
  readmeRst?: BlobNode | null;
  defaultBranchRef: {
    target: {
      oid?: string;
      committedDate?: string;
      tree?: { oid?: string; entries?: Array<{ name: string; type: string }> } | null;
      testSuites?: HeadTestSuites | null;
      all?: { totalCount: number };
      mine?: { totalCount: number };
      early?: { totalCount: number };
      recent?: { nodes: Array<CommitNode | null> };
    } | null;
  } | null;
  packageJson?: BlobNode | null;
  requirementsTxt?: BlobNode | null;
  pyprojectToml?: BlobNode | null;
  workflows?: { entries?: Array<{ name: string; object: BlobNode | null }> } | null;
}

interface CommitNode {
  oid?: string;
  committedDate: string;
  messageHeadline: string;
  additions?: number | null;
  author: { user: { login: string } | null } | null;
  checkSuites: {
    nodes: Array<{
      app: { slug: string } | null;
      conclusion: string | null;
      status: string;
      workflowRun?: { file: { path: string } | null } | null;
    } | null>;
  } | null;
}

const RECENT_COMMITS = 20;
const RECENT_FIELD = `recent: history(first: ${RECENT_COMMITS}) { nodes { oid committedDate messageHeadline additions author { user { login } } checkSuites(first: 10) { nodes { app { slug } conclusion status workflowRun { file { path } } } } } }`;
const FAILED = new Set(["FAILURE", "TIMED_OUT", "CANCELLED", "STARTUP_FAILURE", "ACTION_REQUIRED"]);

/** A commit's GitHub Actions result: failure if any workflow failed, success if one passed, else null (none ran, or skipped/neutral). */
export function actionsResult(node: CommitNode): RecentCommit["ci"] {
  const suites = (node.checkSuites?.nodes ?? []).filter((suite) => suite?.app?.slug === "github-actions" && suite.status === "COMPLETED");
  if (suites.some((suite) => FAILED.has(suite?.conclusion ?? ""))) return "failure";
  return suites.some((suite) => suite?.conclusion === "SUCCESS") ? "success" : null;
}

function toRecentCommits(nodes: Array<CommitNode | null> | undefined): RecentCommit[] | null {
  if (!nodes) return null;
  return nodes.flatMap((node) => {
    if (!node) return [];
    const passingWorkflows = (node.checkSuites?.nodes ?? []).flatMap((suite) => {
      const path = suite?.workflowRun?.file?.path;
      return suite?.app?.slug === "github-actions" && suite.status === "COMPLETED" && suite.conclusion === "SUCCESS" && path ? [path] : [];
    });
    return [{
      at: node.committedDate,
      message: node.messageHeadline.slice(0, 200),
      author: node.author?.user?.login ?? null,
      ci: actionsResult(node),
      passingWorkflows,
      additions: node.additions ?? null,
    }];
  });
}

function toRepoInput(node: RepoNode): RepoInput {
  return {
    name: node.name,
    url: node.url,
    description: node.description,
    homepageUrl: node.homepageUrl?.trim() || null,
    isFork: node.isFork,
    isArchived: node.isArchived,
    isTemplate: node.isTemplate,
    isEmpty: node.isEmpty,
    diskUsageKb: node.diskUsage ?? null,
    stars: node.stargazerCount,
    forks: node.forkCount,
    createdAt: node.createdAt,
    pushedAt: node.pushedAt,
    primaryLanguage: node.primaryLanguage?.name ?? null,
    license: node.licenseInfo ? (node.licenseInfo.spdxId ?? node.licenseInfo.name) : null,
    topics: node.repositoryTopics.nodes.flatMap((item) => (item ? [item.topic.name] : [])),
    languages: Object.fromEntries(
      (node.languages?.edges ?? []).flatMap((edge) => (edge ? [[edge.node.name, edge.size] as const] : [])),
    ),
    rootEntries: null,
    commitCount: null,
    authoredCommitCount: null,
    files: null,
    defaultBranch: node.defaultBranchRef?.name ?? null,
    // Without an uploaded image GitHub generates one, which says nothing the page doesn't.
    ...(node.usesCustomOpenGraphImage && node.openGraphImageUrl?.startsWith("https://repository-images.githubusercontent.com/") ? { image: node.openGraphImageUrl } : {}),
    releases: null,
    tags: null,
    closedIssues: null,
  };
}

/** Picks which repos get file-level detail: the most recently pushed plus the most starred. */
export function selectDetailedRepos(repos: RepoInput[], limit = MAX_DETAILED_REPOS): RepoInput[] {
  const candidates = repos.filter((repo) => !repo.isFork && !repo.isEmpty);
  const byRecency = candidates.slice(0, Math.ceil(limit * 0.6));
  const byStars = [...candidates].sort((a, b) => b.stars - a.stars || a.name.localeCompare(b.name));
  const selected = new Map(byRecency.map((repo) => [repo.name, repo]));
  for (const repo of byStars) {
    if (selected.size >= limit) break;
    selected.set(repo.name, repo);
  }
  return [...selected.values()];
}

function blobField(alias: string, path: string): string {
  return `${alias}: object(expression: ${JSON.stringify(`HEAD:${path}`)}) { ... on Blob { text } }`;
}

/** Authored commits at least LIFESPAN_DAYS before the last push. */
function earlyField(repo: RepoInput): string {
  if (!repo.pushedAt) return "";
  const until = new Date(Date.parse(repo.pushedAt) - LIFESPAN_DAYS * 86_400_000).toISOString();
  return `early: history(first: 0, author: { id: $userId }, until: ${JSON.stringify(until)}) { totalCount }`;
}

const HEAD_FIELDS = "oid committedDate tree { oid entries { name type } }";
const HEAD_TEST_SUITES = `testSuites: checkSuites(first: 5) {
    nodes { app { slug } conclusion status workflowRun { file { path } }
      checkRuns(first: 4) { nodes { conclusion steps(first: 12) { nodes { name conclusion } } } }
    }
  }`;

function detailQuery(repos: RepoInput[], { withHistory }: { withHistory: boolean }): string {
  const fields = repos.map((repo, index) => {
    const parts = [
      withHistory
        ? `defaultBranchRef { target { ... on Commit { ${HEAD_FIELDS} ${HEAD_TEST_SUITES} all: history(first: 0) { totalCount } mine: history(first: 0, author: { id: $userId }) { totalCount } ${earlyField(repo)} ${RECENT_FIELD} } } }`
        : `defaultBranchRef { target { ... on Commit { ${HEAD_FIELDS} ${RECENT_FIELD} } } }`,
      blobField("readmeMd", "README.md"),
      blobField("readmeLower", "readme.md"),
      blobField("readmeRst", "README.rst"),
      blobField("packageJson", "package.json"),
      blobField("requirementsTxt", "requirements.txt"),
      blobField("pyprojectToml", "pyproject.toml"),
      `workflows: object(expression: "HEAD:.github/workflows") { ... on Tree { entries { name object { ... on Blob { text } } } } }`,
    ].filter(Boolean);
    return `r${index}: repository(owner: $owner, name: ${JSON.stringify(repo.name)}) { ${parts.join(" ")} }`;
  });
  return withHistory
    ? `query Details($owner: String!, $userId: ID!) { rateLimit { cost } ${fields.join("\n")} }`
    : `query Details($owner: String!) { rateLimit { cost } ${fields.join("\n")} }`;
}

const clip = (text: string | null | undefined) => (typeof text === "string" ? text.slice(0, MAX_FILE_CHARS) : undefined);

export function passingHeadSteps(suites: HeadTestSuites | null | undefined): Record<string, string[]> | null {
  if (!suites?.nodes) return null;
  const stepsByPath = new Map<string, string[]>();
  for (const suite of suites.nodes) {
    const path = suite?.workflowRun?.file?.path;
    if (!path || suite?.app?.slug !== "github-actions" || suite.conclusion !== "SUCCESS") continue;
    const successful = (suite.checkRuns?.nodes ?? []).flatMap((job) => job?.conclusion === "SUCCESS"
      ? (job.steps?.nodes ?? []).flatMap((step) => step?.conclusion === "SUCCESS" ? [step.name] : [])
      : []);
    stepsByPath.set(path, [...(stepsByPath.get(path) ?? []), ...successful]);
  }
  return Object.fromEntries(stepsByPath);
}

/** Conclusions that say whether the workflow passed. A run cancelled by a newer push, or skipped, says nothing. */
const VERDICTS = new Set(["SUCCESS", "FAILURE", "TIMED_OUT", "STARTUP_FAILURE"]);

type WorkflowSuite = { app: { slug: string } | null; conclusion: string | null; status?: string; workflowRun?: { file: { path: string } | null } | null } | null;

function suitesOf(nodes: WorkflowSuite[] | null | undefined, path: string): NonNullable<WorkflowSuite>[] {
  return (nodes ?? []).flatMap((suite) => (suite?.app?.slug === "github-actions" && suite.workflowRun?.file?.path === path ? [suite] : []));
}

/** Test workflows that are still running on the newest commit, each with the newest earlier commit where they finished. */
export function unfinishedRuns(head: { oid?: string; testSuites?: HeadTestSuites | null }, recent: Array<CommitNode | null>, testPaths: string[]): Array<{ path: string; oid: string; committedAt: string }> {
  return testPaths.flatMap((path) => {
    const current = suitesOf(head.testSuites?.nodes, path);
    const running = current.some((suite) => suite.status !== undefined && suite.status !== "COMPLETED");
    if (!running || current.some((suite) => VERDICTS.has(suite.conclusion ?? ""))) return [];
    const last = recent.find((commit) => commit?.oid && commit.oid !== head.oid && suitesOf(commit.checkSuites?.nodes, path).some((suite) => suite.status === "COMPLETED" && VERDICTS.has(suite.conclusion ?? "")));
    return last?.oid ? [{ path, oid: last.oid, committedAt: last.committedDate }] : [];
  });
}

/** Reads the finished runs that stand in for unfinished ones: one small request, and only when a repo needs it. */
async function fetchPendingRuns(owner: string, details: Details, options: GitHubRequestOptions): Promise<Map<string, PendingRun[]>> {
  const wanted = [...details].flatMap(([repo, detail]) => {
    const target = detail?.defaultBranchRef?.target;
    if (!target) return [];
    return unfinishedRuns(target, target.recent?.nodes ?? [], testWorkflowPaths(workflowTexts(detail))).map((run) => ({ repo, ...run }));
  });
  if (wanted.length === 0) return new Map();
  const fields = wanted.map((run, index) => `r${index}: repository(owner: $owner, name: ${JSON.stringify(run.repo)}) { object(oid: ${JSON.stringify(run.oid)}) { ... on Commit { ${HEAD_TEST_SUITES} } } }`);
  try {
    const { data } = await githubGraphQL<Record<string, { object: { testSuites?: HeadTestSuites | null } | null } | null>>(`query PendingRuns($owner: String!) { rateLimit { cost } ${fields.join("\n")} }`, { owner }, undefined, options);
    const runs = new Map<string, PendingRun[]>();
    wanted.forEach(({ repo, path, committedAt }, index) => {
      const steps = passingHeadSteps(data[`r${index}`]?.object?.testSuites)?.[path] ?? [];
      runs.set(repo, [...(runs.get(repo) ?? []), { path, committedAt, passingSteps: steps }]);
    });
    return runs;
  } catch (error) {
    if (!isTransient(error) && !isRateLimited(error)) throw error;
    logger.warn("github_pending_runs_unavailable", { username: owner, runs: wanted.length });
    return new Map();
  }
}

function workflowTexts(detail: DetailNode | null | undefined): Record<string, string> {
  return Object.fromEntries(
    (detail?.workflows?.entries ?? [])
      .filter((entry) => /\.ya?ml$/i.test(entry.name) && typeof entry.object?.text === "string")
      .slice(0, 10)
      .map((entry) => [entry.name, clip(entry.object?.text) as string]),
  );
}

function applyDetails(repo: RepoInput, detail: DetailNode | null | undefined): RepoInput {
  if (!detail) return repo;
  const target = detail.defaultBranchRef?.target;
  const workflows = workflowTexts(detail);
  const tree = target?.tree;
  const rootEntries: RootEntry[] | null = tree?.entries
    ? tree.entries.map((entry) => ({ name: entry.name, type: entry.type === "tree" ? "tree" : "blob" }))
    : null;
  const files: RepoFiles = {
    readme: clip(detail.readmeMd?.text ?? detail.readmeLower?.text ?? detail.readmeRst?.text),
    packageJson: clip(detail.packageJson?.text),
    requirementsTxt: clip(detail.requirementsTxt?.text),
    pyprojectToml: clip(detail.pyprojectToml?.text),
    workflows,
  };
  return {
    ...repo,
    rootEntries,
    rootTreeOid: tree?.oid ?? null,
    head: target?.oid && target.committedDate
      ? { oid: target.oid, committedAt: target.committedDate, passingSteps: passingHeadSteps(target.testSuites) }
      : null,
    commitCount: target?.all?.totalCount ?? null,
    authoredCommitCount: target?.mine?.totalCount ?? null,
    files,
    recentCommits: toRecentCommits(target?.recent?.nodes),
    earlyAuthoredCommits: target?.early?.totalCount ?? null,
  };
}

/** The profile and its first repos; a smaller page when GitHub can't answer the normal one. */
async function fetchFirstPage(login: string, options: GitHubRequestOptions): Promise<{ user: ProfileQuery["user"]; pageSize: number }> {
  try {
    const { data } = await githubGraphQL<ProfileQuery>(PROFILE_QUERY, { login, first: REPO_PAGE }, REPO_PAGE_TIMEOUT_MS, { ...options, retry: false });
    return { user: data.user, pageSize: REPO_PAGE };
  } catch (error) {
    if (!isTransient(error) || options.signal?.aborted) throw error;
    logger.warn("github_profile_smaller_page", { username: login, first: SMALL_REPO_PAGE });
    const { data } = await githubGraphQL<ProfileQuery>(PROFILE_QUERY, { login, first: SMALL_REPO_PAGE }, undefined, options);
    return { user: data.user, pageSize: SMALL_REPO_PAGE };
  }
}

/** The remaining repos, up to MAX_REPOS. Stops with what it has (`complete: false`) rather than failing the analysis. */
async function fetchMoreRepos(login: string, first: RepoPage, pageSize: number, startedAt: number, options: GitHubRequestOptions): Promise<{ nodes: Array<RepoNode | null>; complete: boolean }> {
  const nodes = [...first.nodes];
  let { pageInfo } = first;
  let size = pageSize;
  while (pageInfo.hasNextPage && pageInfo.endCursor && nodes.length < MAX_REPOS) {
    if (options.signal?.aborted || Date.now() - startedAt > REPO_PAGES_DEADLINE_MS) return { nodes, complete: false };
    try {
      const { data } = await githubGraphQL<{ user: { repositories: RepoPage } | null }>(
        REPO_PAGE_QUERY,
        { login, first: Math.min(size, MAX_REPOS - nodes.length), after: pageInfo.endCursor },
        REPO_PAGE_TIMEOUT_MS,
        { ...options, retry: false },
      );
      const page = data.user?.repositories;
      if (!page) return { nodes, complete: false };
      nodes.push(...page.nodes);
      pageInfo = page.pageInfo;
    } catch (error) {
      if (!isTransient(error)) throw error;
      logger.warn("github_repo_page_failed", { username: login, first: size, read: nodes.length });
      if (size === SMALL_REPO_PAGE) return { nodes, complete: false };
      size = SMALL_REPO_PAGE;
    }
  }
  return { nodes, complete: true };
}

type Details = Map<string, DetailNode | null>;

/**
 * File-level detail for some repos. Counting authored commits on huge repos
 * (e.g. torvalds/linux) can exceed GitHub's time limit, so a slow or failed
 * batch is also asked for in halves, then repo by repo. A repo that is slow on
 * its own is read without commit counts (unknown to the engine, not zero). `onRead` gets each piece as
 * it arrives (a repo can come twice), so its files don't wait for the rest.
 * Repos missing from the map weren't read.
 */
async function fetchDetails(owner: string, userId: string, repos: RepoInput[], options: GitHubRequestOptions, onRead: (details: Details) => void): Promise<Details> {
  const read = async (part: RepoInput[], withHistory: boolean, partOptions: GitHubRequestOptions, timeoutMs?: number): Promise<Details> => {
    const { data } = await githubGraphQL<Record<string, DetailNode | null>>(detailQuery(part, { withHistory }), withHistory ? { owner, userId } : { owner }, timeoutMs, partOptions);
    const details: Details = new Map(part.map((repo, index) => [repo.name, data[`r${index}`] ?? null]));
    onRead(details);
    return details;
  };
  const withoutCounts = async (part: RepoInput[], partOptions: GitHubRequestOptions): Promise<Details> => {
    try {
      return await read(part, false, { ...partOptions, retry: false }, LAST_TRY_TIMEOUT_MS);
    } catch (error) {
      if (!isTransient(error)) throw error;
      return new Map();
    }
  };
  const load = (part: RepoInput[], partOptions: GitHubRequestOptions): Promise<Details> =>
    orSmaller(
      (whole) => read(part, true, whole),
      async (smaller) => {
        if (smaller.signal?.aborted) return new Map();
        logger.warn("github_detail_batch_split", { username: owner, repos: part.length });
        if (part.length === 1) return withoutCounts(part, smaller);
        const size = part.length > SPLIT_TO_SINGLES ? Math.ceil(part.length / 2) : 1;
        const pieces = Array.from({ length: Math.ceil(part.length / size) }, (_, index) => part.slice(index * size, (index + 1) * size));
        return new Map((await Promise.all(pieces.map((piece) => load(piece, smaller)))).flatMap((details) => [...details]));
      },
      partOptions,
    );
  return load(repos, options);
}

/** Releases, tags and closed issues of the inspected repos; null when GitHub couldn't count them. */
async function fetchMaintenance(owner: string, repos: RepoInput[], options: GitHubRequestOptions): Promise<Map<string, MaintenanceNode> | null> {
  if (repos.length === 0) return new Map();
  const fields = repos.map(
    (repo, index) =>
      `r${index}: repository(owner: $owner, name: ${JSON.stringify(repo.name)}) { releases(first: 0) { totalCount } tags: refs(refPrefix: "refs/tags/", first: 0) { totalCount } closedIssues: issues(states: CLOSED, first: 0) { totalCount } }`,
  );
  try {
    const { data } = await githubGraphQL<Record<string, MaintenanceNode | null>>(`query Maintenance($owner: String!) { rateLimit { cost } ${fields.join("\n")} }`, { owner }, undefined, options);
    return new Map(repos.flatMap((repo, index) => { const node = data[`r${index}`]; return node ? [[repo.name, node] as const] : []; }));
  } catch (error) {
    if (!isTransient(error) && !isRateLimited(error)) throw error;
    logger.warn("github_maintenance_unavailable", { username: owner });
    return null;
  }
}

export interface FetchedProfile {
  profile: ProfileInput;
  stats: { requests: number; detailedRepos: number; graphqlCost: number };
}

/**
 * Skip starting the optional sampled-file request after this much elapsed time.
 * Unverified dependency use stays weak, and tests may earn partial credit.
 */
export const PROOF_SAMPLES_DEADLINE_MS = 30_000;

export async function fetchGitHubProfile(
  username: string,
  { signal, samplesDeadlineMs = PROOF_SAMPLES_DEADLINE_MS }: { signal?: AbortSignal; /** Longer where no request limit applies (the GitHub Action). */ samplesDeadlineMs?: number } = {},
): Promise<FetchedProfile> {
  const startedAt = Date.now();
  let requests = 0;
  let graphqlCost = 0;
  const options: GitHubRequestOptions = {
    signal,
    backOff: { error: null },
    onRequest: () => { requests++; },
    onGraphQLCost: (cost) => { graphqlCost += cost; },
  };
  // The calendar is fetched separately: combined with the repos it can exceed
  // GitHub's GraphQL time limit for very large accounts.
  const [first, calendar] = await Promise.all([
    fetchFirstPage(username, options),
    githubGraphQL<CalendarQuery>(CALENDAR_QUERY, { login: username }, undefined, options).catch((error: unknown) => {
      // Rate limiting must surface; anything else degrades to the pushed-at fallback.
      if (isRateLimited(error)) throw error;
      logger.warn("github_calendar_unavailable", { username, error });
      return null;
    }),
  ]);

  if (!first.user) {
    // user(login:) is null for organizations too. Tell them apart with a REST call
    // rather than a GraphQL organization field, which would require read:org.
    if ((await getAccountType(username, options)) === "Organization") {
      throw new AppError(`${username} is an organization. DevPulse analyzes personal GitHub accounts.`, 422, "GITHUB_ORGANIZATION");
    }
    throw new AppError("GitHub user was not found", 404, "GITHUB_USER_NOT_FOUND");
  }

  const user = first.user;
  const listed = await fetchMoreRepos(user.login, user.repositories, first.pageSize, startedAt, options);
  // A push between two pages can move a repo onto both.
  let repos = [...new Map(listed.nodes.flatMap((node) => (node ? [[node.name, toRepoInput(node)] as const] : []))).values()];

  const detailed = selectDetailedRepos(repos);
  const batchSize = Math.ceil(detailed.length / DETAIL_BATCHES) || 1;
  const batches = Array.from({ length: DETAIL_BATCHES }, (_, index) => detailed.slice(index * batchSize, (index + 1) * batchSize)).filter(
    (batch) => batch.length > 0,
  );

  const proofReader = readProof(user.login, detailed, username, startedAt, samplesDeadlineMs, options);
  const homepageChecks = checkHomepages(homepageUrls(repos, detailed), undefined, options.signal);
  const [results, maintenance] = await Promise.all([
    Promise.all(batches.map((batch) => fetchDetails(user.login, user.id, batch, options, proofReader.start))),
    fetchMaintenance(user.login, detailed, options),
  ]);
  const details: Details = new Map(results.flatMap((result) => [...result]));
  if (detailed.length > 0 && details.size === 0) {
    // Nothing but names and languages: a score from that would mean nothing.
    throw new AppError("GitHub took too long to respond", 504, "GITHUB_TIMEOUT");
  }
  const [pendingRuns, proof, homepages] = await Promise.all([fetchPendingRuns(user.login, details, options), proofReader.finish(details), homepageChecks]);
  repos = repos.map((repo) => {
    const counts = maintenance?.get(repo.name);
    const applied = details.has(repo.name) ? applyDetails(repo, details.get(repo.name)) : repo;
    const pending = pendingRuns.get(repo.name);
    const read = applied.head && pending ? { ...applied, head: { ...applied.head, pendingRuns: pending } } : applied;
    return counts
      ? { ...read, releases: counts.releases?.totalCount ?? null, tags: counts.tags?.totalCount ?? null, closedIssues: counts.closedIssues?.totalCount ?? null }
      : read;
  });

  repos = repos.map((repo) => ({
    ...repo,
    ...(proof.trees.has(repo.name) ? { tree: proof.trees.get(repo.name), samples: proof.samples.get(repo.name) ?? null } : {}),
    ...(repo.homepageUrl && homepages.has(repo.homepageUrl) ? { homepageCheck: homepages.get(repo.homepageUrl) } : {}),
  }));

  const inspected = repos.filter((repo) => repo.rootEntries !== null);
  const readGaps: ReadGaps = {
    repositories: !listed.complete,
    details: detailed.filter((repo) => !details.has(repo.name)).map((repo) => repo.name),
    authorship: inspected.filter((repo) => repo.commitCount === null).map((repo) => repo.name),
    trees: proof.targets.filter((name) => !proof.trees.has(name)),
    samples: proof.unread,
    maintenance: maintenance === null,
  };

  const collection = calendar?.data.user?.contributionsCollection;
  const contributions: ContributionDay[] | null = collection
    ? collection.contributionCalendar.weeks.flatMap((week) =>
        week.contributionDays.map((day) => ({ date: day.date, count: day.contributionCount })),
      )
    : null;

  return {
    profile: {
      login: user.login,
      name: user.name,
      bio: user.bio,
      avatarUrl: user.avatarUrl,
      url: user.url,
      createdAt: user.createdAt,
      followers: user.followers.totalCount,
      following: user.following.totalCount,
      publicRepoCount: user.repositories.totalCount,
      repos,
      contributions,
      mergedPullRequests: calendar ? toMergedPullRequests(calendar.data.user?.pullRequests?.nodes) : null,
      readGaps,
    },
    stats: { requests, detailedRepos: inspected.length, graphqlCost },
  };
}

/** Homepages worth checking, inspected repos first. */
function homepageUrls(repos: RepoInput[], detailed: RepoInput[]): string[] {
  const rank = new Map(detailed.map((repo, index) => [repo.name, index]));
  return [...repos]
    .sort((a, b) => (rank.get(a.name) ?? Infinity) - (rank.get(b.name) ?? Infinity))
    .filter((repo) => !repo.isFork && !repo.isEmpty && /^https?:\/\//i.test(repo.homepageUrl ?? ""))
    .map((repo) => repo.homepageUrl as string)
    .slice(0, MAX_HOMEPAGE_CHECKS);
}

/**
 * Trees and sampled files of the top repos. `start` reads a repo as soon as
 * its details arrive, so slow repos don't hold up the others; `finish` reads
 * whatever is left once all details are in. Which repos are read never depends
 * on the order they arrive in. What fails is reported as unread, never as absent.
 */
function readProof(owner: string, detailed: RepoInput[], username: string, startedAt: number, samplesDeadlineMs: number, options: GitHubRequestOptions) {
  const withDetails = (details: Details) => detailed.flatMap((repo) => (details.has(repo.name) ? [applyDetails(repo, details.get(repo.name))] : []));
  // These are read unless their details turn out to be missing, which `finish` makes up for.
  const likely = new Set(detailed.filter((repo) => !repo.isFork && !repo.isEmpty).slice(0, MAX_PROOF_REPOS).map((repo) => repo.name));
  const started = new Set<string>();
  const reads: Array<Promise<{ trees: Map<string, TreeFile[]>; samples: Map<string, Record<string, string>> }>> = [];

  const readSamples = async (trees: Map<string, TreeFile[]>, revisions: Map<string, string>): Promise<Map<string, Record<string, string>>> => {
    const picks = samplePicks(trees);
    if ([...picks.values()].every((paths) => paths.length === 0)) return new Map();
    if (options.signal?.aborted || Date.now() - startedAt > samplesDeadlineMs) {
      logger.warn("github_proof_samples_skipped", { username, repos: trees.size, elapsedMs: Date.now() - startedAt });
      return new Map();
    }
    return fetchAllSamples(owner, picks, options, revisions);
  };
  const readFiles = async (targets: RepoInput[]) => {
    const revisions = new Map(targets.flatMap((repo) => (repo.head ? [[repo.name, repo.head.oid] as const] : [])));
    const listed = new Set<string>();
    const sampling: Array<Promise<Map<string, Record<string, string>>>> = [];
    // Each repo's files are read as soon as its own tree is in.
    const trees = await fetchAllTrees(owner, targets, options, (piece) => {
      const fresh = new Map([...piece].filter(([name]) => !listed.has(name)));
      if (fresh.size === 0) return;
      for (const name of fresh.keys()) listed.add(name);
      const samples = readSamples(fresh, revisions);
      samples.catch(() => {}); // Awaited below, once every tree is in.
      sampling.push(samples);
    });
    return { trees, samples: new Map((await Promise.all(sampling)).flatMap((samples) => [...samples])) };
  };
  const begin = (targets: RepoInput[]) => {
    const fresh = targets.filter((repo) => !started.has(repo.name));
    if (fresh.length === 0) return;
    for (const repo of fresh) started.add(repo.name);
    const reading = readFiles(fresh);
    reading.catch(() => {}); // `finish` reports it; until then it isn't an unhandled rejection.
    reads.push(reading);
  };

  return {
    start: (details: Details) => begin(proofRepos(withDetails(details)).filter((repo) => likely.has(repo.name))),
    finish: async (details: Details) => {
      const targets = proofRepos(withDetails(details));
      begin(targets);
      const done = await Promise.all(reads);
      const trees = new Map(done.flatMap((read) => [...read.trees]));
      const samples = new Map(done.flatMap((read) => [...read.samples]));
      // Files were chosen for these repos but their contents never came back.
      const unread = [...samplePicks(trees)].filter(([name, paths]) => paths.length > 0 && !samples.has(name)).map(([name]) => name);
      if (unread.length > 0 || trees.size < targets.length) logger.warn("github_proof_incomplete", { username, targets: targets.length, trees: trees.size, unread: unread.length });
      return { trees, samples, unread, targets: targets.map((repo) => repo.name) };
    },
  };
}

interface ReadmeNode {
  readmeMd?: BlobNode | null;
  readmeLower?: BlobNode | null;
  readmeRst?: BlobNode | null;
}

const MAX_README_CHARS = 20_000;

/**
 * README text for specific repos of one owner, in a single GraphQL request.
 * Used to build the "Ask this profile" index; only public objects are read,
 * so a token with no scopes is enough.
 */
export async function fetchReadmes(owner: string, repoNames: string[], options?: GitHubRequestOptions): Promise<Map<string, string>> {
  if (repoNames.length === 0) return new Map();
  const fields = repoNames
    .map(
      (name, index) =>
        `r${index}: repository(owner: $owner, name: ${JSON.stringify(name)}) { ${blobField("readmeMd", "README.md")} ${blobField("readmeLower", "readme.md")} ${blobField("readmeRst", "README.rst")} }`,
    )
    .join("\n");
  const { data } = await githubGraphQL<Record<string, ReadmeNode | null>>(`query Readmes($owner: String!) {\n${fields}\n}`, { owner }, undefined, options);
  const readmes = new Map<string, string>();
  repoNames.forEach((name, index) => {
    const node = data[`r${index}`];
    const text = node?.readmeMd?.text ?? node?.readmeLower?.text ?? node?.readmeRst?.text;
    if (text) readmes.set(name, text.slice(0, MAX_README_CHARS));
  });
  return readmes;
}
