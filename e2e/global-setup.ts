import { execSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { PrismaClient, type Prisma } from "@prisma/client";
import { SCORING_VERSION } from "../src/engine";
import demoReport from "../src/demo/demo-report.json";
import {
  CACHED_USER,
  CODING,
  E2E_DATABASE_URL,
  E2E_PORT,
  FOREIGN_IDS,
  HIRING_WORKSPACE,
  OUTSIDER_NAME,
  OUTSIDER_STORAGE_STATE,
  OUTSIDER_WORKSPACE,
  SECOND_USER,
  SEEDED_INVITE_TOKEN,
  STORAGE_STATE,
} from "./config";

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

/** Seeds a session for the user and writes its cookie as a Playwright storage state. */
async function signIn(prisma: PrismaClient, userId: string, path: string) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1_000);
  await prisma.session.create({ data: { userId, tokenHash: sha256(token), expiresAt } });
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(
    path,
    JSON.stringify({
      cookies: [
        {
          name: "session_token",
          value: token,
          domain: "localhost",
          path: "/",
          expires: Math.floor(expiresAt.getTime() / 1_000),
          httpOnly: true,
          secure: false,
          sameSite: "Lax",
        },
      ],
      origins: [{ origin: `http://localhost:${E2E_PORT}`, localStorage: [] }],
    }),
  );
}

/**
 * Resets the e2e database; seeds a signed-in user, two cached reports, and a
 * second user (with their own workspace and invite); writes both session cookies.
 */
export default async function globalSetup() {
  const host = new URL(E2E_DATABASE_URL).hostname;
  // This truncates every table. Never point it at a real database.
  if (!["localhost", "127.0.0.1", "::1", "postgres"].includes(host)) {
    throw new Error(`Refusing to reset non-local database host "${host}". Set E2E_DATABASE_URL to a throwaway Postgres.`);
  }

  execSync("npx prisma migrate deploy", {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: E2E_DATABASE_URL, DIRECT_URL: E2E_DATABASE_URL },
  });

  const prisma = new PrismaClient({ datasourceUrl: E2E_DATABASE_URL });
  try {
    await prisma.$executeRawUnsafe(
      'TRUNCATE "CodingProfile", "Activity", "Note", "Application", "Candidate", "Job", "Invite", "Membership", "Organization", "AnalysisHistory", "InterviewQuestionSet", "JobRequirementSet", "ScoreSnapshot", "ProfileChunk", "Analysis", "RateLimitBucket", "Session", "User" CASCADE',
    );

    const user = await prisma.user.create({
      data: { googleId: "e2e-google-id", email: "e2e@example.com", name: "Erin Tester", avatar: null },
    });
    await signIn(prisma, user.id, STORAGE_STATE);

    // A second user with a workspace of their own, to prove workspaces are isolated.
    const outsider = await prisma.user.create({
      data: { googleId: "e2e-outsider-google-id", email: "outsider@example.com", name: OUTSIDER_NAME, avatar: null },
    });
    await signIn(prisma, outsider.id, OUTSIDER_STORAGE_STATE);
    const otherOrg = await prisma.organization.create({
      data: { ...OUTSIDER_WORKSPACE, memberships: { create: { userId: outsider.id, role: "owner" } } },
    });
    await prisma.job.create({ data: { id: FOREIGN_IDS.job, organizationId: otherOrg.id, title: "Secret role", createdById: outsider.id } });
    await prisma.candidate.create({ data: { id: FOREIGN_IDS.candidate, organizationId: otherOrg.id, name: "Their Candidate", addedById: outsider.id } });
    await prisma.application.create({ data: { id: FOREIGN_IDS.application, organizationId: otherOrg.id, jobId: FOREIGN_IDS.job, candidateId: FOREIGN_IDS.candidate } });
    await prisma.organization.create({ data: { ...HIRING_WORKSPACE, memberships: { create: { userId: user.id, role: "owner" } } } });
    await prisma.invite.create({
      data: {
        tokenHash: sha256(SEEDED_INVITE_TOKEN),
        organizationId: otherOrg.id,
        role: "member",
        createdById: outsider.id,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1_000),
      },
    });

    const now = new Date();
    const far = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1_000);
    const base = { ...demoReport, meta: { ...demoReport.meta, scoringVersion: SCORING_VERSION, analyzedAt: now.toISOString() } };
    // A synthetic second profile with a different shape, so comparisons and role weighting show real differences.
    const factors: Record<string, number> = { repositoryQuality: 0.5, projectComplexity: 0.45, skillDiversity: 0.7, activity: 1, engineeringPractices: 1 };
    const categories = base.scoring.categories.map((category) => ({
      ...category,
      score: Math.min(category.max, Math.round(category.score * (factors[category.id] ?? 1) + (category.id === "engineeringPractices" ? 4 : 0))),
    }));
    const second = {
      ...base,
      score: categories.reduce((total, category) => total + category.score, 0),
      scoring: { ...base.scoring, categories },
      profile: { ...base.profile, username: SECOND_USER, name: "Fixture Developer", url: `https://github.com/${SECOND_USER}` },
    };
    for (const report of [base, second]) {
      await prisma.analysis.create({
        data: {
          username: report.profile.username.toLowerCase(),
          scoringVersion: SCORING_VERSION,
          result: report as unknown as Prisma.InputJsonValue,
          createdAt: now,
          expiresAt: far,
        },
      });
    }
    if (base.profile.username.toLowerCase() !== CACHED_USER) throw new Error("demo-report.json no longer matches CACHED_USER");

    // Coding profiles, as the fetchers would store them.
    const fetchedAt = now.toISOString();
    await prisma.codingProfile.createMany({
      data: [
        {
          platform: "leetcode",
          handle: CODING.leetcode,
          version: 1,
          fetchedAt: now,
          facts: {
            platform: "leetcode",
            handle: CODING.leetcode,
            solved: { easy: 90, medium: 140, hard: 25 },
            topics: ["Array", "String", "Hash Table", "Two Pointers", "Sliding Window", "Binary Search", "Tree", "Depth-First Search", "Breadth-First Search", "Dynamic Programming", "Greedy", "Stack"].map((name, i) => ({ name, solved: 40 - i * 2 })),
            languages: [{ name: "C++", solved: 255 }],
            contest: { rating: 1820, attended: 14, topPercentage: 9.4 },
            activity: { activeDays: 110, submissions: 520, busiestWeekShare: 0.06, lastActiveAt: fetchedAt },
            fetchedAt,
          },
        },
        {
          platform: "codeforces",
          handle: CODING.codeforces,
          version: 1,
          fetchedAt: now,
          facts: {
            platform: "codeforces",
            handle: CODING.codeforces,
            rating: 1380,
            maxRating: 1452,
            rank: "pupil",
            maxRank: "specialist",
            registeredAt: "2024-08-01T00:00:00.000Z",
            contests: 9,
            lastContestAt: fetchedAt,
            solved: 140,
            solvedByRating: [
              { rating: 800, count: 60 },
              { rating: 1100, count: 50 },
              { rating: 1400, count: 30 },
            ],
            topTags: [
              { name: "greedy", count: 55 },
              { name: "math", count: 48 },
            ],
            activity: { solvedLastYear: 70, activeDays: 45, lastAcceptedAt: fetchedAt },
            fetchedAt,
          },
        },
      ],
    });

    // Score history: an earlier analysis 8 points lower, before Tailwind CSS showed up in code.
    const categoryScores = Object.fromEntries(base.scoring.categories.map((category) => [category.id, category.score]));
    const technologies = base.technologies
      .filter((technology) => technology.strength === "strong" && technology.category !== "language")
      .map((technology) => technology.name)
      .sort();
    await prisma.scoreSnapshot.createMany({
      data: [
        {
          username: CACHED_USER,
          analyzedAt: new Date(now.getTime() - 60 * 24 * 60 * 60 * 1_000),
          scoringVersion: SCORING_VERSION,
          score: base.score - 8,
          categories: { ...categoryScores, repositoryQuality: categoryScores.repositoryQuality - 5, skillDiversity: categoryScores.skillDiversity - 3 },
          technologies: technologies.filter((name) => name !== "Tailwind CSS"),
          originalRepos: base.repoStats.original - 2,
        },
        { username: CACHED_USER, analyzedAt: now, scoringVersion: SCORING_VERSION, score: base.score, categories: categoryScores, technologies, originalRepos: base.repoStats.original },
      ],
    });
  } finally {
    await prisma.$disconnect();
  }
}
