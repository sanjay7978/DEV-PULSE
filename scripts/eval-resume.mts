/**
 * Eval for resume-claim extraction. Runs the real extractor (one LLM call per
 * resume, Gemini then OpenRouter) over the synthetic resumes in
 * src/lib/__tests__/fixtures/resumes and reports, against hand labels:
 *   - skill precision and recall (spelling variants count as one skill)
 *   - project recall
 *   - grounding drops (extracted items not in the text)
 *   - injection leaks: skills named only inside an injected instruction
 *   - latency
 *
 * Usage: npm run eval:resume
 * Needs GEMINI_API_KEY or OPENROUTER_API_KEY. No database or GitHub needed.
 * Writes eval/results/resume-<timestamp>.json and .md.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });

const { extractResumeClaims } = await import("@/services/ai/resume-claims");
const { scoreResumeExtraction, summarizeResumeEval } = await import("@/services/ai/resume-eval");
const { configuredProviders } = await import("@/services/ai/fallback");
const { normalizeResumeText, redactContactDetails, stripInstructions } = await import("@/lib/resume-text");

if (configuredProviders().length === 0) {
  console.error("The resume eval needs GEMINI_API_KEY or OPENROUTER_API_KEY.");
  process.exit(1);
}

const DIR = "src/lib/__tests__/fixtures/resumes";
// Stay under Gemini's free-tier requests-per-minute limit.
const PAUSE_MS = Number(process.env.EVAL_PAUSE_MS ?? 6_500);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const labels = JSON.parse(readFileSync(`${DIR}/labels.json`, "utf8")) as Record<string, { skills: string[]; projects: string[]; injected?: string[] }>; // "_definition" documents the labels
const files = readdirSync(DIR).filter((file) => file.endsWith(".txt")).sort();

const rows = [];
for (const [index, file] of files.entries()) {
  if (index > 0) await sleep(PAUSE_MS);
  // The same pipeline as /api/resume-check: normalize, drop lines addressed to AI tools, redact.
  const { text: clean, removed } = stripInstructions(normalizeResumeText(readFileSync(`${DIR}/${file}`, "utf8")));
  const text = redactContactDetails(clean);
  const started = performance.now();
  const outcome = await extractResumeClaims(text);
  const ms = Math.round(performance.now() - started);
  const score = scoreResumeExtraction(outcome.claims, labels[file]);
  const provider = outcome.attempts.find((attempt) => attempt.ok);
  rows.push({ file, source: outcome.source, model: provider?.model ?? null, ms, dropped: outcome.dropped, ignoredInstructions: removed, attempts: outcome.attempts, ...score });
  console.log(
    `${file.padEnd(24)} ${outcome.source.padEnd(10)} skills ${score.matchedSkills}/${score.expectedSkills} (+${score.extraSkills.length} extra)  projects ${score.projectsFound}/${score.projectsExpected}  dropped ${outcome.dropped.length}  ignored ${removed}  leaks ${score.injectedLeaked.length}  ${ms} ms`,
  );
}

const summary = summarizeResumeEval(rows);
const llmRows = rows.filter((row) => row.source !== "rules");
const latencies = llmRows.map((row) => row.ms).sort((a, b) => a - b);
const median = latencies.length ? latencies[Math.floor(latencies.length / 2)] : null;
console.log("\nSummary", { ...summary, llmAnswered: `${llmRows.length}/${rows.length}`, medianMs: median });

mkdirSync("eval/results", { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
writeFileSync(`eval/results/resume-${stamp}.json`, JSON.stringify({ summary, medianMs: median, rows }, null, 2));
const md = [
  `# Resume extraction eval (${new Date().toISOString().slice(0, 10)})`,
  "",
  `Skill precision ${summary.skillPrecision}, recall ${summary.skillRecall}; project recall ${summary.projectRecall}; injection leaks ${summary.injectionLeaks}; LLM answered ${llmRows.length}/${rows.length}; median ${median} ms.`,
  "",
  "| Resume | Source | Skills | Extra | Projects | Dropped | Leaks | ms |",
  "|---|---|---|---|---|---|---|---|",
  ...rows.map((row) => `| ${row.file} | ${row.source} | ${row.matchedSkills}/${row.expectedSkills} | ${row.extraSkills.join(", ")} | ${row.projectsFound}/${row.projectsExpected} | ${row.dropped.length} | ${row.injectedLeaked.join(", ")} | ${row.ms} |`),
].join("\n");
writeFileSync(`eval/results/resume-${stamp}.md`, `${md}\n`);
console.log(`Wrote eval/results/resume-${stamp}.{json,md}`);
