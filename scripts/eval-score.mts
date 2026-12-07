/**
 * Score calibration: does the Developer Intelligence Score agree with
 * people? Reads hand labels from eval/score-labels/labels.csv
 * (username,human_level,labeler,notes), scores each profile with the current
 * engine and reports:
 *   - Spearman correlation between the human level and the score
 *   - band-match accuracy (same level) and within-one-level accuracy
 *   - a confusion matrix, human level × engine level
 *   - the 10 biggest disagreements, each with its category breakdown
 *
 * GitHub data is cached per user in eval/.cache/github (gitignored), so a
 * re-run after a scoring change costs no requests. Pass --refresh to fetch
 * again. No database, no LLM. Needs GITHUB_TOKEN for profiles not cached.
 *
 * Usage: npm run eval:score [-- --refresh] [-- --labels path/to/labels.csv]
 * Writes eval/results/score-<timestamp>.json and .md, and rewrites the
 * "Score calibration" block in README.md.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { config } from "dotenv";
import { z } from "zod";

config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });

const { analyzeProfile, SCORING_VERSION } = await import("@/engine");
const { profileInputSchema } = await import("@/lib/profile-input-schema");
const { calibrate, combineLabels, parseLabels, readmeBlock, renderMarkdown, replaceReadmeBlock } = await import("@/lib/score-calibration");

const args = process.argv.slice(2);
const refresh = args.includes("--refresh");
const labelsPath = args.includes("--labels") ? args[args.indexOf("--labels") + 1] : "eval/score-labels/labels.csv";
const CACHE_DIR = "eval/.cache/github";
const cacheSchema = z.object({ fetchedAt: z.string(), profile: profileInputSchema });

const { rows, errors } = parseLabels(readFileSync(labelsPath, "utf8"));
if (errors.length > 0) {
  console.error(`Fix ${labelsPath} first:\n${errors.map((error) => `  ${error}`).join("\n")}`);
  process.exit(1);
}
const labels = combineLabels(rows);
if (labels.length === 0) {
  console.log(`No labels in ${labelsPath} yet. Add one row per profile a person has judged, then run this again.`);
  process.exit(0);
}

mkdirSync(CACHE_DIR, { recursive: true });

async function snapshot(username: string) {
  const file = `${CACHE_DIR}/${username.toLowerCase()}.json`;
  if (!refresh && existsSync(file)) {
    const cached = cacheSchema.safeParse(JSON.parse(readFileSync(file, "utf8")));
    if (cached.success) return { ...cached.data, cached: true };
  }
  const { fetchGitHubProfile } = await import("@/services/github/profile");
  const { profile } = await fetchGitHubProfile(username);
  const entry = { fetchedAt: new Date().toISOString(), profile };
  writeFileSync(file, JSON.stringify(entry));
  return { ...entry, cached: false };
}

const scored = [];
const skipped: string[] = [];
let fetched = 0;
for (const label of labels) {
  try {
    const { fetchedAt, profile, cached } = await snapshot(label.username);
    if (!cached) fetched += 1;
    // Scored as of the snapshot, so a cached profile always gets the same result.
    const result = analyzeProfile(profile, new Date(fetchedAt));
    scored.push({ username: label.username, score: result.score, categories: result.categories.map(({ label: name, score, max }) => ({ label: name, score, max })) });
    console.log(`${label.username}: ${result.score} (human: ${label.level.label}${label.spread > 0 ? `, labelers ${label.spread} level(s) apart` : ""})${cached ? "" : " [fetched]"}`);
  } catch (error) {
    const reason = error instanceof Error ? error.message : "unknown error";
    skipped.push(`${label.username}: ${reason}`);
    console.warn(`${label.username}: skipped (${reason})`);
  }
}

const report = calibrate(labels, scored);
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const date = new Date().toISOString().slice(0, 10);
const base = `eval/results/score-${stamp}`;
mkdirSync("eval/results", { recursive: true });
writeFileSync(`${base}.json`, `${JSON.stringify({ scoringVersion: SCORING_VERSION, date, labelsFile: labelsPath, summary: report, scored, skipped }, null, 2)}\n`);
writeFileSync(`${base}.md`, renderMarkdown(report, { date, scoringVersion: SCORING_VERSION, skipped }));
const readme = readFileSync("README.md", "utf8");
writeFileSync("README.md", replaceReadmeBlock(readme, readmeBlock(report, { date, scoringVersion: SCORING_VERSION, file: `${base}.md` })));

console.log(
  `\n${report.profiles} profiles (${fetched} fetched from GitHub, ${report.profiles - fetched} from cache). Spearman ${report.spearman?.toFixed(2) ?? "n/a"}, band match ${Math.round(report.bandAccuracy * 100)}%, within one level ${Math.round(report.withinOneLevel * 100)}%.\nWrote ${base}.json, ${base}.md and the README block.`,
);
