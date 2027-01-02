/**
 * Regenerates the landing-page sample, so visitors can see a full report
 * without signing in and without spending API quota.
 *
 * It saves four files:
 *   src/demo/demo-profile.json   the public GitHub snapshot the engine reads
 *   src/demo/demo-insights.json  the AI-written text
 *   src/demo/demo-milestones.json  commit dates for the sample's Year in code
 *   src/demo/demo-report.json  the report the engine gives for them (`npm run demo:score` redoes only this)
 *
 * Usage: npm run demo:generate [-- <username>]   (default: the project author)
 *        npm run demo:generate -- --milestones    (only the commit dates, for the saved snapshot)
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
const { scoreDemo } = await import("@/demo/score-demo");
const { findSecrets } = await import("@/engine/evidence");

/** The commit dates behind the saved snapshot's story. Exits without writing when GitHub didn't answer for all of them. */
async function writeMilestones() {
  const { default: demoModule } = await import("@/demo/demo-report");
  const { analysisResultSchema } = await import("@/lib/schemas");
  const { fetchCode } = await import("@/services/github/then-now");
  const { CODE_KEY, wantedMilestones, milestonesSchema } = await import("@/lib/milestones");
  const { fetchMilestones, fetchMoments } = await import("@/services/github/milestones");
  const { originStory, wantedMoments } = await import("@/lib/origin-story");
  const report = analysisResultSchema.parse((demoModule as unknown as { default?: unknown }).default ?? demoModule);
  const lookups = await fetchMilestones(report.profile.username, wantedMilestones(report));
  const failed = lookups.flatMap((lookup) => lookup.failed.map((key) => `${lookup.repo} ${key}`));
  if (failed.length > 0) {
    console.error(`Not writing the milestones: GitHub didn't answer for ${failed.join(", ")}. Run again with --milestones.`);
    process.exit(1);
  }
  const sorted = Object.fromEntries(lookups.sort((a, b) => a.repo.localeCompare(b.repo)).map((lookup) => [lookup.repo, Object.fromEntries(Object.entries(lookup.events).sort(([a], [b]) => a.localeCompare(b)))]));
  const moments = await fetchMoments(report.profile.username, wantedMoments(originStory(report, sorted)));
  const unread = moments.filter((item) => !item.moment).map(({ want }) => `${want.repo} ${want.commit.slice(0, 7)}`);
  if (unread.length > 0) {
    console.error(`Not writing the milestones: GitHub didn't return ${unread.join(", ")}. Run again with --milestones.`);
    process.exit(1);
  }
  for (const { want, moment } of moments) for (const key of want.keys) sorted[want.repo][key]!.moment = moment!;
  for (const repo of Object.values(originStory(report, sorted).ends ?? {})) {
    (sorted[repo] ??= {})[CODE_KEY] = await fetchCode(report.profile.username, repo, report.projects.find((project) => project.name === repo)?.technologies ?? []);
  }
  writeFileSync("src/demo/demo-milestones.json", `${JSON.stringify(milestonesSchema.parse(sorted), null, 2)}\n`);
  console.log(`Wrote commit dates for ${lookups.length} sample repositories and ${moments.length} commits`);
}

if (process.argv[2] === "--milestones") {
  await writeMilestones();
  process.exit(0);
}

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
writeFileSync("src/demo/demo-report.json", `${JSON.stringify(scoreDemo(snapshot, insights), null, 2)}\n`);
console.log(
  `Wrote the demo snapshot for @${username}: score ${engine.score} (scoring ${engine.version}), ${stats.requests} GitHub requests in ${(githubMs / 1_000).toFixed(1)} s, insights from ${outcome.source}`,
);
await writeMilestones();
