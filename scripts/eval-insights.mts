/**
 * Eval for the AI insights layer. Runs the real pipeline (GitHub → engine →
 * LLM → grounding) against real accounts and reports:
 *   - schema validity: did the provider return output that passed zod?
 *   - citation validity: strengths citing repos that don't exist or don't count
 *   - hallucinated technologies: tech names the model used without evidence
 *     (caught and removed by the grounding filter)
 *   - leaks: anything ungrounded left in the FINAL output (should be zero)
 *
 * Usage: npm run eval [-- user1 user2 ...]
 * Needs GITHUB_TOKEN and at least one of GEMINI_API_KEY / OPENROUTER_API_KEY.
 * Writes eval/results/<timestamp>.json and .md.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });

const { findUngroundedTechnologies } = await import("@/engine");
const { allowedTechnologies } = await import("@/services/ai/grounding");
const { analyzeProfile } = await import("@/engine");
const { fetchGitHubProfile } = await import("@/services/github/profile");
const { generateInsights } = await import("@/services/ai");

// A spread of profile shapes: sparse, systems, frontend, prolific OSS, ML, framework author, ML educator, app developer.
const DEFAULT_USERS = ["octocat", "torvalds", "gaearon", "sindresorhus", "karpathy", "yyx990803", "rasbt", "kentcdodds"];

interface Row {
  username: string;
  ok: boolean;
  error?: string;
  score?: number;
  source?: string;
  schemaValid?: boolean;
  attempts?: string[];
  strengthsFromModel?: number;
  strengthsKept?: number;
  invalidCitations?: string[];
  hallucinatedTechnologies?: string[];
  sentencesRemoved?: number;
  leaks?: string[];
  latencyMs?: number;
}

const users = process.argv.slice(2).filter((arg) => !arg.startsWith("-"));
const rows: Row[] = [];

for (const username of users.length > 0 ? users : DEFAULT_USERS) {
  const started = Date.now();
  try {
    const { profile } = await fetchGitHubProfile(username);
    const engine = analyzeProfile(profile, new Date());
    const outcome = await generateInsights({ profile, engine });
    const grounding = outcome.grounding;

    const finalText = [
      outcome.summary,
      outcome.insights.projectInsights,
      outcome.insights.profileAssessment,
      ...outcome.insights.strengths.map((strength) => strength.text),
    ].join("\n");
    const leaks = findUngroundedTechnologies(finalText, allowedTechnologies(engine));

    rows.push({
      username,
      ok: true,
      score: engine.score,
      source: outcome.source,
      schemaValid: outcome.source !== "rules",
      attempts: outcome.attempts.map((attempt) => `${attempt.provider}:${attempt.ok ? "ok" : attempt.error}`),
      strengthsFromModel: grounding ? outcome.insights.strengths.length + grounding.strengthsDropped : undefined,
      strengthsKept: outcome.insights.strengths.length,
      invalidCitations: grounding?.invalidCitations ?? [],
      hallucinatedTechnologies: grounding?.ungroundedTechnologies ?? [],
      sentencesRemoved: grounding?.sentencesRemoved ?? 0,
      leaks,
      latencyMs: Date.now() - started,
    });
    console.log(`✓ ${username}: score ${engine.score}, ${outcome.source}, hallucinated [${(grounding?.ungroundedTechnologies ?? []).join(", ")}], leaks [${leaks.join(", ")}]`);
  } catch (error) {
    rows.push({ username, ok: false, error: error instanceof Error ? error.message : String(error), latencyMs: Date.now() - started });
    console.log(`✗ ${username}: ${error instanceof Error ? error.message : error}`);
  }
}

const completed = rows.filter((row) => row.ok);
const aiRows = completed.filter((row) => row.schemaValid);
const summary = {
  profiles: rows.length,
  completed: completed.length,
  schemaValidRate: completed.length ? aiRows.length / completed.length : 0,
  profilesWithInvalidCitations: aiRows.filter((row) => (row.invalidCitations?.length ?? 0) > 0).length,
  profilesWithHallucinatedTech: aiRows.filter((row) => (row.hallucinatedTechnologies?.length ?? 0) > 0).length,
  totalHallucinatedTech: aiRows.reduce((sum, row) => sum + (row.hallucinatedTechnologies?.length ?? 0), 0),
  strengthsDroppedRate:
    aiRows.reduce((sum, row) => sum + ((row.strengthsFromModel ?? 0) - (row.strengthsKept ?? 0)), 0) /
    Math.max(1, aiRows.reduce((sum, row) => sum + (row.strengthsFromModel ?? 0), 0)),
  leaksInFinalOutput: completed.reduce((sum, row) => sum + (row.leaks?.length ?? 0), 0),
  medianLatencyMs: completed.map((row) => row.latencyMs ?? 0).sort((a, b) => a - b)[Math.floor(completed.length / 2)] ?? 0,
};

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
mkdirSync("eval/results", { recursive: true });
writeFileSync(`eval/results/${stamp}.json`, JSON.stringify({ summary, rows }, null, 2));

const percent = (value: number) => `${Math.round(value * 100)}%`;
const markdown = [
  `# Insights eval — ${new Date().toISOString()}`,
  "",
  `| Metric | Value |`,
  `|---|---|`,
  `| Profiles completed | ${summary.completed}/${summary.profiles} |`,
  `| LLM output passed schema validation | ${percent(summary.schemaValidRate)} |`,
  `| Profiles where the model cited invalid repos | ${summary.profilesWithInvalidCitations} |`,
  `| Profiles where the model named undetected technologies | ${summary.profilesWithHallucinatedTech} (${summary.totalHallucinatedTech} mentions) |`,
  `| Model strengths dropped by grounding | ${percent(summary.strengthsDroppedRate)} |`,
  `| Ungrounded technologies left in final output | ${summary.leaksInFinalOutput} |`,
  `| Median latency | ${(summary.medianLatencyMs / 1000).toFixed(1)} s |`,
  "",
  `| User | Score | Source | Strengths kept / from model | Invalid citations | Hallucinated tech (removed) | Leaks |`,
  `|---|---:|---|---|---|---|---|`,
  ...rows.map((row) =>
    row.ok
      ? `| ${row.username} | ${row.score} | ${row.source} | ${row.strengthsKept}/${row.strengthsFromModel ?? "—"} | ${row.invalidCitations?.join(", ") || "—"} | ${row.hallucinatedTechnologies?.join(", ") || "—"} | ${row.leaks?.join(", ") || "—"} |`
      : `| ${row.username} | — | error: ${row.error} | | | | |`,
  ),
  "",
].join("\n");
writeFileSync(`eval/results/${stamp}.md`, markdown);
console.log(`\n${markdown}\nWrote eval/results/${stamp}.{json,md}`);

if (summary.leaksInFinalOutput > 0) process.exitCode = 1;
