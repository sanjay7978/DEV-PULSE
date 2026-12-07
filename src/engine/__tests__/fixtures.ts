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

/** Source files that import what `strongRepo` declares. */
export const STRONG_SOURCES: Record<string, string> = {
  "src/app/page.tsx": 'import { useState } from "react";\nexport default function Page() { return null; }\n',
  "src/lib/db.ts": 'import { PrismaClient } from "@prisma/client";\nexport const db = new PrismaClient();\n',
  "src/lib/auth.ts": 'import NextAuth from "next-auth";\nexport const auth = NextAuth({});\n',
  "src/lib/payments.ts": 'import Stripe from "stripe";\nexport const stripe = new Stripe("key");\n',
  "src/server/socket.ts": 'import { Server } from "socket.io";\nexport const io = new Server();\n',
};

/** A real test file with test cases. */
export const REAL_TEST = 'import { describe, expect, it } from "vitest";\n\ndescribe("stock", () => {\n  it("reserves items", () => {\n    expect(1).toBe(1);\n  });\n});\n';

/**
 * `strongRepo` with the proof the engine now asks for: a file tree with a
 * real test suite, the files read, a passing CI run and a live homepage.
 */
export function provenRepo(name: string, overrides: Partial<RepoInput> = {}): RepoInput {
  const sources = Object.keys(STRONG_SOURCES);
  const extraSources = Array.from({ length: 7 }, (_, index) => `src/features/module-${index}.ts`);
  const tests = ["tests/stock.test.ts", "tests/orders.test.ts", "tests/auth.test.ts"];
  return strongRepo(name, {
    tree: [...sources, ...extraSources, ...tests].map((path) => ({ path, size: 1_200 })),
    samples: { ...STRONG_SOURCES, "tests/stock.test.ts": REAL_TEST, "tests/orders.test.ts": REAL_TEST },
    recentCommits: [
      { at: "2026-10-10T00:00:00Z", message: "Reserve stock before payment", author: "dev", ci: "success" },
      { at: "2026-10-01T00:00:00Z", message: "Add order webhooks", author: "dev", ci: "success" },
    ],
    homepageCheck: { ok: true, status: 200, reason: "HTTP 200" },
    ...overrides,
  });
}

/**
 * A genuinely strong developer: eight proven, long-lived, released projects
 * with descriptive commits, PRs merged into well-known repos, and a steady
 * year. Asserted to score 75+.
 */
export function strongProfile(): ProfileInput {
  const names = ["inventory-service", "billing-api", "chat-server", "ledger", "scheduler", "search-api", "media-pipeline", "notify-hub"];
  return profile(
    names.map((name) =>
      provenRepo(name, { releases: 3, closedIssues: 12, earlyAuthoredCommits: 15, commitCount: 120, authoredCommitCount: 110, stars: 4, forks: 1 }),
    ),
    {
      contributions: weeklyContributions(44),
      mergedPullRequests: [
        { repo: "vitest-dev/vitest", owner: "vitest-dev", stars: 13_000, mergedAt: "2026-08-01T00:00:00Z", mergedBy: "maintainer" },
        { repo: "prisma/prisma", owner: "prisma", stars: 40_000, mergedAt: "2026-06-01T00:00:00Z", mergedBy: "maintainer" },
        { repo: "fastify/fastify", owner: "fastify", stars: 32_000, mergedAt: "2026-03-01T00:00:00Z", mergedBy: "maintainer" },
      ],
    },
  );
}
