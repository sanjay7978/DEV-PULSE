import { AppError } from "@/lib/errors";
import { LIFESPAN_DAYS, type ContributionDay, type MergedPullRequest, type ProfileInput, type RecentCommit, type RepoFiles, type RepoInput, type RootEntry, type TreeFile } from "@/engine";
import { getAccountType, githubGraphQL, type GitHubRequestOptions } from "./client";
import { fetchSamples, fetchTreesResilient, proofRepos, samplePicks } from "./proof-sample";
import { checkHomepages, MAX_HOMEPAGE_CHECKS } from "@/services/homepage-check";
import { logger } from "@/lib/logger";

/**
 * Fetches everything the engine needs in seven GraphQL requests, in four rounds:
 *   1. (parallel) profile + up to 100 owned repos with languages, topics and
 *      license; and the contribution calendar;
 *   2. (three parallel batches) for the most relevant repos: root file
 *      listing, README, manifests, workflows, total vs. authored commits,
 *      and the latest 20 default-branch commits with their GitHub Actions
 *      result. Paths that don't exist simply resolve to null;
 *   3. the trees of the top repos (proof-sample.ts);
 *   4. the test and source files chosen from those trees.
 * Homepage URLs are checked in parallel with rounds 3–4 (not GitHub). If
 * round 3 or 4 fails, the engine gives the name-based evidence half credit.
 * The REST version needed ~120 rate-limited calls plus ~300 raw fetches.
 */

const MAX_DETAILED_REPOS = 24;
const DETAIL_BATCHES = 3;
const MAX_FILE_CHARS = 100_000;

const PROFILE_QUERY = /* GraphQL */ `
  query Profile($login: String!) {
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
      repositories(first: 100, ownerAffiliations: OWNER, privacy: PUBLIC, orderBy: { field: PUSHED_AT, direction: DESC }) {
        totalCount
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
          repositoryTopics(first: 10) { nodes { topic { name } } }
          languages(first: 10, orderBy: { field: SIZE, direction: DESC }) { edges { size node { name } } }
          releases(first: 0) { totalCount }
          tags: refs(refPrefix: "refs/tags/", first: 0) { totalCount }
          closedIssues: issues(states: CLOSED, first: 0) { totalCount }
        }
      }
    }
    rateLimit { cost remaining resetAt }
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
    repositories: { totalCount: number; nodes: Array<RepoNode | null> };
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
  repositoryTopics: { nodes: Array<{ topic: { name: string } } | null> };
  languages: { edges: Array<{ size: number; node: { name: string } } | null> } | null;
  releases?: { totalCount: number } | null;
  tags?: { totalCount: number } | null;
  closedIssues?: { totalCount: number } | null;
}

interface BlobNode {
  text?: string | null;
}

interface HeadTestSuites {
  nodes: Array<{
    app: { slug: string } | null;
    conclusion: string | null;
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
const RECENT_FIELD = `recent: history(first: ${RECENT_COMMITS}) { nodes { committedDate messageHeadline additions author { user { login } } checkSuites(first: 10) { nodes { app { slug } conclusion status workflowRun { file { path } } } } } }`;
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
    releases: node.releases?.totalCount ?? null,
    tags: node.tags?.totalCount ?? null,
    closedIssues: node.closedIssues?.totalCount ?? null,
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
    nodes { app { slug } conclusion workflowRun { file { path } }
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

function applyDetails(repo: RepoInput, detail: DetailNode | null | undefined): RepoInput {
  if (!detail) return repo;
  const target = detail.defaultBranchRef?.target;
  const workflows = Object.fromEntries(
    (detail.workflows?.entries ?? [])
      .filter((entry) => /\.ya?ml$/i.test(entry.name) && typeof entry.object?.text === "string")
      .slice(0, 10)
      .map((entry) => [entry.name, clip(entry.object?.text) as string]),
  );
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

export interface FetchedProfile {
  profile: ProfileInput;
  stats: { requests: number; detailedRepos: number; graphqlCost: number };
}

/**
 * Skip starting the optional sampled-file request after this much elapsed time.
 * Unverified dependency use stays weak, and tests may earn partial credit.
 */
export const PROOF_SAMPLES_DEADLINE_MS = 20_000;

export async function fetchGitHubProfile(username: string, { signal }: { signal?: AbortSignal } = {}): Promise<FetchedProfile> {
  const startedAt = Date.now();
  let requests = 0;
  let graphqlCost = 0;
  const options: GitHubRequestOptions = {
    signal,
    onRequest: () => { requests++; },
    onGraphQLCost: (cost) => { graphqlCost += cost; },
  };
  // The calendar is fetched separately: combined with 100 repos it can exceed
  // GitHub's GraphQL time limit for very large accounts.
  const [{ data }, calendar] = await Promise.all([
    githubGraphQL<ProfileQuery>(PROFILE_QUERY, { login: username }, undefined, options),
    githubGraphQL<CalendarQuery>(CALENDAR_QUERY, { login: username }, undefined, options).catch((error: unknown) => {
      // Rate limiting must surface; anything else degrades to the pushed-at fallback.
      if (error instanceof AppError && error.code === "GITHUB_RATE_LIMITED") throw error;
      logger.warn("github_calendar_unavailable", { username, error });
      return null;
    }),
  ]);

  if (!data.user) {
    // user(login:) is null for organizations too. Tell them apart with a REST call
    // rather than a GraphQL organization field, which would require read:org.
    if ((await getAccountType(username, options)) === "Organization") {
      throw new AppError(`${username} is an organization. DevPulse analyzes personal GitHub accounts.`, 422, "GITHUB_ORGANIZATION");
    }
    throw new AppError("GitHub user was not found", 404, "GITHUB_USER_NOT_FOUND");
  }

  const user = data.user;
  let repos = user.repositories.nodes.flatMap((node) => (node ? [toRepoInput(node)] : []));

  const detailed = selectDetailedRepos(repos);
  const batchSize = Math.ceil(detailed.length / DETAIL_BATCHES) || 1;
  const batches = Array.from({ length: DETAIL_BATCHES }, (_, index) => detailed.slice(index * batchSize, (index + 1) * batchSize)).filter(
    (batch) => batch.length > 0,
  );

  const results = await Promise.all(
    batches.map((batch) =>
      githubGraphQL<Record<string, DetailNode | null>>(detailQuery(batch, { withHistory: true }), {
        owner: user.login,
        userId: user.id,
      }, undefined, options).catch((error: unknown) => {
        // Counting authored commits on huge repos (e.g. torvalds/linux) can exceed
        // GitHub's time limit. Retry without commit counts rather than failing;
        // the engine treats missing counts as unknown, not as zero.
        if (signal?.aborted && error instanceof AppError && error.code === "GITHUB_TIMEOUT") return null;
        if (error instanceof AppError && (error.code === "GITHUB_API_ERROR" || error.code === "GITHUB_TIMEOUT")) {
          logger.warn("github_detail_batch_retry", { username, repos: batch.length, code: error.code });
          return githubGraphQL<Record<string, DetailNode | null>>(detailQuery(batch, { withHistory: false }), { owner: user.login }, undefined, options)
            .catch((retryError: unknown) => {
              if (signal?.aborted && retryError instanceof AppError && retryError.code === "GITHUB_TIMEOUT") return null;
              throw retryError;
            });
        }
        throw error;
      }),
    ),
  );
  const details = new Map<string, DetailNode | null>();
  batches.forEach((batch, batchIndex) => {
    const result = results[batchIndex];
    if (result) batch.forEach((repo, index) => details.set(repo.name, result.data[`r${index}`] ?? null));
  });
  repos = repos.map((repo) => (details.has(repo.name) ? applyDetails(repo, details.get(repo.name)) : repo));

  const proof = await readProof(user.login, repos, detailed.map((repo) => repo.name), username, startedAt, options);
  repos = repos.map((repo) => ({
    ...repo,
    ...(proof.trees.has(repo.name) ? { tree: proof.trees.get(repo.name), samples: proof.samples.get(repo.name) ?? null } : {}),
    ...(repo.homepageUrl && proof.homepages.has(repo.homepageUrl) ? { homepageCheck: proof.homepages.get(repo.homepageUrl) } : {}),
  }));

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
    },
    stats: { requests, detailedRepos: repos.filter((repo) => repo.rootEntries !== null).length, graphqlCost },
  };
}


/** Trees, sampled files and homepage checks. Failures degrade to "not read" (half credit), except rate limiting. */
async function readProof(owner: string, repos: RepoInput[], detailedOrder: string[], username: string, startedAt: number, options: GitHubRequestOptions) {
  const rank = new Map(detailedOrder.map((name, index) => [name, index]));
  const ordered = [...repos].sort((a, b) => (rank.get(a.name) ?? Infinity) - (rank.get(b.name) ?? Infinity));
  const targets = proofRepos(ordered.filter((repo) => rank.has(repo.name)));
  const homepageUrls = ordered
    .filter((repo) => !repo.isFork && !repo.isEmpty && /^https?:\/\//i.test(repo.homepageUrl ?? ""))
    .map((repo) => repo.homepageUrl as string)
    .slice(0, MAX_HOMEPAGE_CHECKS);

  const degrade = (step: string) => (error: unknown) => {
    if (error instanceof AppError && error.code === "GITHUB_RATE_LIMITED") throw error;
    logger.warn("github_proof_unavailable", { username, step, code: error instanceof AppError ? error.code : "unknown" });
    return null;
  };

  const filesRead = (async () => {
    if (targets.length === 0 || options.signal?.aborted) return { trees: new Map<string, TreeFile[]>(), samples: new Map<string, Record<string, string>>() };
    const read = await fetchTreesResilient(owner, targets, options).catch(degrade("trees"));
    const trees = read?.trees ?? new Map<string, TreeFile[]>();
    const picks = samplePicks(trees);
    if ([...picks.values()].every((paths) => paths.length === 0)) return { trees, samples: new Map<string, Record<string, string>>() };
    if (options.signal?.aborted || Date.now() - startedAt > PROOF_SAMPLES_DEADLINE_MS) {
      logger.warn("github_proof_samples_skipped", { username, elapsedMs: Date.now() - startedAt });
      return { trees, samples: new Map<string, Record<string, string>>() };
    }
    const samples = (await fetchSamples(owner, picks, options, new Map(targets.flatMap((repo) => repo.head ? [[repo.name, repo.head.oid]] : []))).catch(degrade("samples"))) ?? new Map<string, Record<string, string>>();
    return { trees, samples };
  })();
  const [{ trees, samples }, homepages] = await Promise.all([filesRead, checkHomepages(homepageUrls, undefined, options.signal)]);
  return { trees, samples, homepages };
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
