import { execSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { PrismaClient, type Prisma } from "@prisma/client";
import { SCORING_VERSION } from "../src/engine";
import demoReport from "../src/demo/demo-report.json";
import { CACHED_USER, E2E_DATABASE_URL, E2E_PORT, SECOND_USER, STORAGE_STATE } from "./config";

/** Resets the e2e database, seeds a signed-in user and two cached reports, and writes the session cookie. */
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
      'TRUNCATE "AnalysisHistory", "InterviewQuestionSet", "Analysis", "RateLimitBucket", "Session", "User" CASCADE',
    );

    const user = await prisma.user.create({
      data: { googleId: "e2e-google-id", email: "e2e@example.com", name: "Erin Tester", avatar: null },
    });
    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1_000);
    await prisma.session.create({
      data: { userId: user.id, tokenHash: createHash("sha256").update(token).digest("hex"), expiresAt },
    });

    const now = new Date();
    const far = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1_000);
    const base = { ...demoReport, meta: { ...demoReport.meta, scoringVersion: SCORING_VERSION, analyzedAt: now.toISOString() } };
    const second = {
      ...base,
      score: Math.max(0, base.score - 20),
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

    mkdirSync(dirname(STORAGE_STATE), { recursive: true });
    writeFileSync(
      STORAGE_STATE,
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
  } finally {
    await prisma.$disconnect();
  }
}
