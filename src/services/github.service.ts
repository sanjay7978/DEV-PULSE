import { AppError } from "@/lib/errors";
import { getGitHubEnv } from "@/lib/env";
import type {
  GitHubLanguages,
  GitHubProfileData,
  GitHubRepository,
  GitHubUser,
  RepositorySourceFile,
} from "@/types";

const GITHUB_API = "https://api.github.com";
const MAX_REPOSITORIES = 100;
const MAX_SOURCE_SCAN_REPOSITORIES = 20;
const MAX_CONCURRENT_REQUESTS = 8;
const ROOT_FILES = ["package.json", "requirements.txt", "Dockerfile"] as const;
const README_CANDIDATES = ["README.md", "readme.md", "Readme.md"] as const;

interface GitHubContentEntry {
  type: "file" | "dir" | "symlink" | "submodule";
  path: string;
  download_url: string | null;
}

function headers(): HeadersInit {
  const token = getGitHubEnv().GITHUB_TOKEN;
  return {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "dev-pulse",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

function isTimeout(error: unknown): boolean {
  return error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
}

/** GitHub signals rate limiting with 429, or 403 plus x-ratelimit-remaining: 0 / retry-after. */
function rateLimitError(response: Response): AppError | undefined {
  const remaining = response.headers.get("x-ratelimit-remaining");
  const retryAfter = response.headers.get("retry-after");
  const isRateLimited =
    response.status === 429 || (response.status === 403 && (remaining === "0" || retryAfter !== null));
  if (!isRateLimited) return undefined;

  const resetEpoch = Number(response.headers.get("x-ratelimit-reset"));
  const retryAfterSeconds = retryAfter
    ? Number(retryAfter)
    : Number.isFinite(resetEpoch) && resetEpoch > 0
      ? Math.max(1, Math.ceil(resetEpoch - Date.now() / 1_000))
      : 60;
  return new AppError(
    "GitHub's API rate limit was reached. Please try again later.",
    503,
    "GITHUB_RATE_LIMITED",
    retryAfterSeconds,
  );
}

/**
 * Fetches a GitHub API path. Required requests throw typed errors; optional
 * ones return undefined on failure, except for rate limiting, which always
 * throws — silently continuing would produce a wrong (too low) score.
 */
async function githubRequest<T>(path: string, options: { optional: true }): Promise<T | undefined>;
async function githubRequest<T>(path: string, options?: { optional?: false }): Promise<T>;
async function githubRequest<T>(path: string, { optional = false } = {}): Promise<T | undefined> {
  let response: Response;
  try {
    response = await fetch(`${GITHUB_API}${path}`, {
      headers: headers(),
      signal: AbortSignal.timeout(optional ? 10_000 : 15_000),
      next: { revalidate: 300 },
    });
  } catch (error) {
    if (optional) return undefined;
    if (isTimeout(error)) throw new AppError("GitHub took too long to respond", 504, "GITHUB_TIMEOUT");
    throw new AppError("GitHub could not be reached", 502, "GITHUB_API_ERROR");
  }

  if (response.ok) return (await response.json()) as T;

  const limited = rateLimitError(response);
  if (limited) throw limited;
  if (response.status === 401) {
    // Only happens with a bad server token; every request would fail the same way.
    console.error("GitHub rejected GITHUB_TOKEN (HTTP 401). Rotate the token or unset it.");
    throw new AppError("GitHub analysis is temporarily unavailable", 503, "SERVICE_UNAVAILABLE");
  }
  if (optional) return undefined;
  if (response.status === 404) throw new AppError("GitHub user was not found", 404, "GITHUB_USER_NOT_FOUND");
  if (response.status === 403) throw new AppError("GitHub refused the request", 502, "GITHUB_FORBIDDEN");
  throw new AppError("GitHub API request failed", 502, "GITHUB_API_ERROR");
}

async function fetchRawText(url: string): Promise<string | undefined> {
  try {
    const response = await fetch(url, {
      headers: { "User-Agent": "dev-pulse" },
      signal: AbortSignal.timeout(8_000),
      next: { revalidate: 300 },
    });
    if (!response.ok) return undefined;
    return (await response.text()).slice(0, 200_000);
  } catch {
    return undefined;
  }
}

/** Runs `task` over `items` with at most `limit` in flight, preserving order. */
async function mapWithConcurrency<T, R>(items: T[], limit: number, task: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await task(items[index]);
    }
  });
  await Promise.all(workers);
  return results;
}

function rawBaseUrl(repository: GitHubRepository): string {
  // Branch names may contain "/", which must stay a path separator.
  const branch = repository.default_branch.split("/").map(encodeURIComponent).join("/");
  return `https://raw.githubusercontent.com/${repository.full_name}/${branch}`;
}

async function getRepositorySourceFiles(repository: GitHubRepository): Promise<RepositorySourceFile[]> {
  const rawBase = rawBaseUrl(repository);

  const rootFiles = await Promise.all(
    ROOT_FILES.map(async (path) => {
      const content = await fetchRawText(`${rawBase}/${path}`);
      return content === undefined ? undefined : { path, content };
    }),
  );

  let readme: RepositorySourceFile | undefined;
  for (const candidate of README_CANDIDATES) {
    const content = await fetchRawText(`${rawBase}/${candidate}`);
    if (content !== undefined) {
      readme = { path: "README.md", content };
      break;
    }
  }

  const workflowEntries = await githubRequest<GitHubContentEntry[]>(
    `/repos/${repository.full_name}/contents/.github/workflows?ref=${encodeURIComponent(repository.default_branch)}`,
    { optional: true },
  );
  const workflowFiles = await Promise.all(
    (Array.isArray(workflowEntries) ? workflowEntries : [])
      .filter((entry) => entry.type === "file" && entry.download_url && /\.ya?ml$/i.test(entry.path))
      .slice(0, 10)
      .map(async (entry) => {
        const content = await fetchRawText(entry.download_url as string);
        return content === undefined ? undefined : { path: entry.path, content };
      }),
  );

  return [...rootFiles, readme, ...workflowFiles].filter(
    (file): file is RepositorySourceFile => file !== undefined,
  );
}

export async function getGitHubProfile(username: string): Promise<GitHubProfileData> {
  const encodedUsername = encodeURIComponent(username);
  const [user, repositories] = await Promise.all([
    githubRequest<GitHubUser>(`/users/${encodedUsername}`),
    githubRequest<GitHubRepository[]>(
      `/users/${encodedUsername}/repos?per_page=${MAX_REPOSITORIES}&sort=updated&type=owner`,
    ),
  ]);

  const relevantRepositories = repositories.filter((repository) => !repository.fork && !repository.archived);

  const languageEntries = await mapWithConcurrency(relevantRepositories, MAX_CONCURRENT_REQUESTS, async (repository) => {
    const languages = await githubRequest<GitHubLanguages>(`/repos/${repository.full_name}/languages`, {
      optional: true,
    });
    return [repository.full_name, languages ?? {}] as const;
  });

  const sourceEntries = await mapWithConcurrency(
    relevantRepositories.slice(0, MAX_SOURCE_SCAN_REPOSITORIES),
    MAX_CONCURRENT_REQUESTS,
    async (repository) => [repository.full_name, await getRepositorySourceFiles(repository)] as const,
  );

  return {
    user,
    repositories: relevantRepositories,
    languagesByRepo: Object.fromEntries(languageEntries),
    sourceFilesByRepo: Object.fromEntries(sourceEntries),
  };
}
