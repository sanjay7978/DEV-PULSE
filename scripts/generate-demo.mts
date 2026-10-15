/**
 * Regenerates the static demo report shown on the landing page, so visitors
 * can see a full report without signing in and without spending API quota.
 *
 * Usage: npm run demo:generate [-- <username>]   (default: the project author)
 * Needs GITHUB_TOKEN and an LLM key (falls back to rule-based insights).
 */
import { writeFileSync } from "node:fs";
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });

const { runAnalysis } = await import("@/services/analysis");
const { analysisResultSchema } = await import("@/lib/schemas");

const username = process.argv[2] ?? "sanjay7978";
const { result, outcome } = await runAnalysis(username, { aiAllowed: true });
const validated = analysisResultSchema.parse(result);

writeFileSync("src/demo/demo-report.json", `${JSON.stringify(validated, null, 2)}\n`);
console.log(`Wrote src/demo/demo-report.json for @${username}: score ${validated.score}, insights from ${outcome.source}`);
