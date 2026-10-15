import type { ContributionDay, ProfileInput, RepoInput } from "../types";

export const NOW = new Date("2026-10-15T12:00:00Z");

let counter = 0;

export function repo(overrides: Partial<RepoInput> = {}): RepoInput {
  counter += 1;
  const name = overrides.name ?? `project-${counter}`;
  return {
    name,
    url: `https://github.com/dev/${name}`,
    description: null,
    homepageUrl: null,
    isFork: false,
    isArchived: false,
    isTemplate: false,
    isEmpty: false,
    diskUsageKb: 500,
    stars: 0,
    forks: 0,
    createdAt: "2025-01-01T00:00:00Z",
    pushedAt: "2026-09-01T00:00:00Z",
    primaryLanguage: "TypeScript",
    license: null,
    topics: [],
    languages: { TypeScript: 50_000 },
    rootEntries: [],
    commitCount: 40,
    authoredCommitCount: 40,
    files: {},
    ...overrides,
  };
}

export function profile(repos: RepoInput[], overrides: Partial<ProfileInput> = {}): ProfileInput {
  return {
    login: "dev",
    name: "Dev",
    bio: null,
    avatarUrl: "https://avatars.githubusercontent.com/u/1",
    url: "https://github.com/dev",
    createdAt: "2020-01-01T00:00:00Z",
    followers: 10,
    following: 5,
    publicRepoCount: repos.length,
    repos,
    contributions: null,
    ...overrides,
  };
}

/** One contribution on each of the given number of most recent weeks. */
export function weeklyContributions(weeks: number, now = NOW): ContributionDay[] {
  return Array.from({ length: weeks }, (_, index) => ({
    date: new Date(now.getTime() - (index * 7 + 1) * 86_400_000).toISOString().slice(0, 10),
    count: 3,
  }));
}

export const GOOD_README = [
  "# Inventory Service",
  "",
  "A production-style inventory management API with role-based access, background jobs, and full test coverage.",
  "It powers a small storefront and has been running for a year with real users and real orders flowing through it.",
  "",
  "## Features",
  "- Stock tracking across warehouses with optimistic locking",
  "- Webhooks for low-stock alerts and nightly reconciliation jobs",
  "",
  "## Installation",
  "```bash",
  "npm install && npm run dev",
  "```",
  "",
  "## Architecture",
  "The API is split into a thin HTTP layer, a service layer, and a repository layer backed by PostgreSQL.",
].join("\n");

export function packageJson(dependencies: string[], devDependencies: string[] = [], testScript = "vitest run"): string {
  return JSON.stringify({
    name: "x",
    scripts: { test: testScript },
    dependencies: Object.fromEntries(dependencies.map((name) => [name, "^1.0.0"])),
    devDependencies: Object.fromEntries(devDependencies.map((name) => [name, "^1.0.0"])),
  });
}

/** A realistic, well-engineered full-stack repository. */
export function strongRepo(name: string, overrides: Partial<RepoInput> = {}): RepoInput {
  return repo({
    name,
    description: "Inventory management API with background jobs",
    homepageUrl: `https://${name}.vercel.app`,
    license: "MIT",
    topics: ["nextjs", "postgresql"],
    languages: { TypeScript: 120_000, CSS: 5_000 },
    rootEntries: [
      { name: "src", type: "tree" },
      { name: "tests", type: "tree" },
      { name: "Dockerfile", type: "blob" },
      { name: "tsconfig.json", type: "blob" },
      { name: "package.json", type: "blob" },
    ],
    files: {
      readme: GOOD_README,
      packageJson: packageJson(["next", "react", "@prisma/client", "next-auth", "stripe", "socket.io"], ["vitest", "typescript"]),
      workflows: { "ci.yml": "jobs:\n  test:\n    steps:\n      - uses: actions/setup-node@v4\n      - run: npm test" },
    },
    ...overrides,
  });
}
