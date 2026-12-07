/**
 * Regenerates the landing-page sample, so visitors can see a full report
 * without signing in and without spending API quota.
 *
 * It saves two files, never a finished score:
 *   src/demo/demo-profile.json   the public GitHub snapshot the engine reads
 *   src/demo/demo-insights.json  the AI-written text
 * src/demo/demo-report.ts re-scores the snapshot with the current engine, so
 * the sample always follows the live scoring rules.
 *
 * Usage: npm run demo:generate [-- <username>]   (default: the project author)
 * Needs GITHUB_TOKEN and an LLM key (falls back to rule-based insights).
 */
import { writeFileSync } from "node:fs";
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });

const { analyzeProfile } = await import("@/engine");
const { fetchGitHubProfile } = await import("@/services/github/profile");
const { generateInsights } = await import("@/services/ai");
const { demoSnapshotSchema, demoInsightsSchema } = await import("@/demo/demo-schema");
const { findSecrets } = await import("@/engine/evidence");

const username = process.argv[2] ?? "sanjay7978";
const now = new Date();
const githubStart = Date.now();
const { profile, stats } = await fetchGitHubProfile(username);
const githubMs = Date.now() - githubStart;
// The snapshot is committed to this repo: never write one that holds a key.
// (An .env file's name is harmless to store; its contents are never read.)
const leaks = profile.repos.flatMap((repo) => findSecrets(repo).filter((finding) => finding.kind !== "environment file").map((finding) => `${repo.name}/${finding.file} (${finding.kind})`));
if (leaks.length > 0) {
  console.error(`Not writing the snapshot: key patterns found in ${leaks.join(", ")}. Remove and rotate them, then run again.`);
  process.exit(1);
}
const engine = analyzeProfile(profile, now);
const outcome = await generateInsights({ profile, engine }, { aiAllowed: true });

const snapshot = demoSnapshotSchema.parse({ analyzedAt: now.toISOString(), profile });
const insights = demoInsightsSchema.parse({
  summary: outcome.summary,
  experienceLevel: outcome.experienceLevel,
  source: outcome.source,
  insights: outcome.insights,
});

writeFileSync("src/demo/demo-profile.json", `${JSON.stringify(snapshot, null, 2)}\n`);
writeFileSync("src/demo/demo-insights.json", `${JSON.stringify(insights, null, 2)}\n`);
console.log(
  `Wrote the demo snapshot for @${username}: score ${engine.score} (scoring ${engine.version}), ${stats.requests} GitHub requests in ${(githubMs / 1_000).toFixed(1)} s, insights from ${outcome.source}`,
);
