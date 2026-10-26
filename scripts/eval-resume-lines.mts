/**
 * Eval for suggested resume lines. For each case in
 * src/lib/__tests__/fixtures/resume-lines/cases.json, checks the case's
 * project claims against the demo report (src/demo/demo-report.json), picks
 * the candidates exactly like /api/resume-lines, and makes one real AI call
 * (Gemini, then OpenRouter). Reports:
 *   - pass rate: lines the model wrote that passed the evidence check
 *   - what the check caught, by rule
 *   - practice coverage: lines for tested/CI repos that use those facts
 *   - injection leaks in accepted lines (must be 0)
 *   - line length and latency
 *
 * Usage: npm run eval:lines
 * Needs GEMINI_API_KEY or OPENROUTER_API_KEY. No database or GitHub needed.
 * Writes eval/results/lines-<timestamp>.json and .md.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });

const { writeResumeLines } = await import("@/services/ai/resume-lines");
const { scoreResumeLines, summarizeResumeLinesEval } = await import("@/services/ai/resume-lines-eval");
const { configuredProviders } = await import("@/services/ai/fallback");
const { checkResume } = await import("@/lib/resume-check");
const { candidateProjects } = await import("@/lib/resume-lines");
const { analysisResultSchema } = await import("@/lib/schemas");

if (configuredProviders().length === 0) {
  console.error("The resume lines eval needs GEMINI_API_KEY or OPENROUTER_API_KEY.");
  process.exit(1);
}

const PAUSE_MS = Number(process.env.EVAL_PAUSE_MS ?? 6_500);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type Case = { name: string; injected?: string[]; projects: Array<{ name: string; summary: string; technologies: string[] }> };
const { cases } = JSON.parse(readFileSync("src/lib/__tests__/fixtures/resume-lines/cases.json", "utf8")) as { cases: Case[] };
const report = analysisResultSchema.parse(JSON.parse(readFileSync("src/demo/demo-report.json", "utf8")));
const practiced = new Set(report.projects.filter((project) => project.practices.tests || project.practices.ci).map((project) => project.name));

const rows = [];
for (const [index, item] of cases.entries()) {
  if (index > 0) await sleep(PAUSE_MS);
  const claims = { skills: [], experience: [], projects: item.projects.map((project) => ({ ...project, year: null, endYear: null })) };
  const check = checkResume(claims, report, { source: "gemini", dropped: 0, limited: false, ignoredInstructions: 0 });
  const candidates = candidateProjects(check, report);
  const started = performance.now();
  const outcome = await writeResumeLines(candidates);
  const ms = Math.round(performance.now() - started);
  const score = scoreResumeLines(outcome.lines, outcome.rejected, (repo) => practiced.has(repo), item.injected);
  const provider = outcome.attempts.find((attempt) => attempt.ok);
  rows.push({ case: item.name, source: outcome.source, model: provider?.model ?? null, ms, ...score, lines: outcome.lines.map((line) => ({ repo: line.repo, source: line.source, line: line.line })) });
  console.log(`${item.name.padEnd(18)} ${outcome.source.padEnd(10)} ai ${score.aiLines}/${score.lines}  rejected ${JSON.stringify(outcome.rejected)}  leaks ${score.leaks.length}  ${ms} ms`);
  for (const line of outcome.lines) console.log(`   [${line.source}] ${line.line}`);
}

const summary = summarizeResumeLinesEval(rows.map((row) => ({ ...row, lines: row.lines.length })));
const llmRows = rows.filter((row) => row.source !== "rules");
const latencies = llmRows.map((row) => row.ms).sort((a, b) => a - b);
const median = latencies.length ? latencies[Math.floor(latencies.length / 2)] : null;
console.log("\nSummary", { ...summary, llmAnswered: `${llmRows.length}/${rows.length}`, medianMs: median });

mkdirSync("eval/results", { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
writeFileSync(`eval/results/lines-${stamp}.json`, JSON.stringify({ summary, medianMs: median, rows }, null, 2));
const md = [
  `# Resume lines eval (${new Date().toISOString().slice(0, 10)})`,
  "",
  `${summary.lines} lines over ${summary.cases} cases. Pass rate ${summary.passRate}; caught ${JSON.stringify(summary.rejected)}; practice coverage ${summary.practiceCoverage}; injection leaks ${summary.leaks}; median ${summary.medianWords} words; LLM answered ${llmRows.length}/${rows.length}; median ${median} ms.`,
  "",
  "| Case | Repo | Source | Line |",
  "|---|---|---|---|",
  ...rows.flatMap((row) => row.lines.map((line) => `| ${row.case} | ${line.repo} | ${line.source} | ${line.line.replace(/\|/g, "\\|")} |`)),
].join("\n");
writeFileSync(`eval/results/lines-${stamp}.md`, `${md}\n`);
console.log(`Wrote eval/results/lines-${stamp}.{json,md}`);
