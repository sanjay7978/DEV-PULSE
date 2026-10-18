/**
 * Eval for "Ask this profile" (RAG chat). For each profile it runs the real
 * analysis (rule-based insights, to save LLM quota), builds the retrieval
 * index, asks fixed questions through the real chat pipeline, and reports:
 *   - answers with at least one valid citation, and invalid citations caught
 *   - unsupported answers (claims with no citation)
 *   - README-based answers that attribute the claim to the developer
 *   - honest "no evidence" replies for a technology the profile doesn't have
 *   - latency
 *
 * Usage: npm run eval:chat [-- user1 user2 ...]
 * Needs GITHUB_TOKEN and GEMINI_API_KEY (embeddings + answers), plus a LOCAL
 * Postgres with pgvector for the index (EVAL_DATABASE_URL, default the
 * Docker database from CLAUDE.md). It refuses to run against a remote database.
 * Writes eval/results/chat-<timestamp>.json and .md.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });

// The index is written to the database: never touch a real one.
const databaseUrl = process.env.EVAL_DATABASE_URL ?? "postgresql://postgres:devpulse@localhost:55432/devpulse";
const host = new URL(databaseUrl).hostname;
if (!["localhost", "127.0.0.1", "::1"].includes(host)) {
  console.error(`Refusing to write the eval index to non-local database host "${host}". Set EVAL_DATABASE_URL to a local Postgres with pgvector.`);
  process.exit(1);
}
process.env.DATABASE_URL = databaseUrl;

const { runAnalysis } = await import("@/services/analysis");
const { ensureProfileIndex, retrieve } = await import("@/services/rag/index");
const { answerProfileQuestion } = await import("@/services/ai/profile-chat");
const { CHAT_EVAL_QUESTIONS, scoreChatAnswer, summarizeChatEval } = await import("@/services/ai/chat-eval");
const { configuredEmbedder } = await import("@/services/ai/embeddings");
const { configuredProviders } = await import("@/services/ai/fallback");
const { prisma } = await import("@/lib/prisma");

type Score = ReturnType<typeof scoreChatAnswer>;

if (configuredProviders().length === 0 || !configuredEmbedder()) {
  console.error("The chat eval needs GEMINI_API_KEY (embeddings and answers).");
  process.exit(1);
}

// Same spread of profile shapes as the insights eval.
const DEFAULT_USERS = ["octocat", "torvalds", "gaearon", "sindresorhus", "karpathy", "yyx990803", "rasbt", "kentcdodds"];
// Stay under Gemini's free-tier requests-per-minute limit.
const PAUSE_MS = Number(process.env.EVAL_PAUSE_MS ?? 6_500);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

interface Row {
  username: string;
  questionId: string;
  question: string;
  ok: boolean;
  error?: string;
  answer?: string;
  provider?: string;
  /** Provider attempts, with the error for failed ones (e.g. "HTTP 429"). */
  attempts?: string[];
  score?: Score;
  index?: { chunks: number; readmeChunks: number; embedded: boolean };
  retrieval?: { usedVectors: boolean; readmeChunks: number };
  latencyMs: number;
}

const users = process.argv.slice(2).filter((arg) => !arg.startsWith("-"));
const rows: Row[] = [];

for (const username of users.length > 0 ? users : DEFAULT_USERS) {
  let report;
  let index;
  try {
    ({ result: report } = await runAnalysis(username, { aiAllowed: false }));
    index = await ensureProfileIndex(report);
    console.log(`• ${username}: score ${report.score}, index ${index.chunks} chunks (${index.readmeChunks} README), embedded ${index.embedded}${index.embedded ? "" : " (embeddings failed or rate-limited: full-text only)"}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    for (const item of CHAT_EVAL_QUESTIONS) rows.push({ username, questionId: item.id, question: item.question, ok: false, error: message, latencyMs: 0 });
    console.log(`✗ ${username}: ${message}`);
    continue;
  }

  for (const item of CHAT_EVAL_QUESTIONS) {
    await sleep(PAUSE_MS);
    const started = Date.now();
    try {
      const retrieval = await retrieve(username, item.question, { embedded: index.embedded });
      const outcome = await answerProfileQuestion({ report, question: item.question, history: [], chunks: retrieval.chunks, onText: () => undefined, onReset: () => undefined });
      const absentTechnologyExpected = item.absentTechnology !== undefined && !report.technologies.some((technology) => technology.name === item.absentTechnology && technology.strength === "strong");
      const score = scoreChatAnswer(outcome.result, outcome.check, { absentTechnologyExpected });
      rows.push({
        username,
        questionId: item.id,
        question: item.question,
        ok: true,
        answer: outcome.result.answer,
        provider: outcome.result.source,
        attempts: outcome.attempts.map((attempt) => `${attempt.provider}${attempt.model ? `(${attempt.model})` : ""}:${attempt.ok ? "ok" : attempt.error}`),
        score,
        index: { chunks: index.chunks, readmeChunks: index.readmeChunks, embedded: index.embedded },
        retrieval: { usedVectors: retrieval.usedVectors, readmeChunks: retrieval.chunks.filter((chunk) => chunk.kind === "readme").length },
        latencyMs: Date.now() - started,
      });
      const flags = [
        score.answered ? `${score.citations} citations` : `NOT ANSWERED (${outcome.attempts.map((attempt) => attempt.error ?? "ok").join("; ") || "no provider"})`,
        score.invalidCitations ? `${score.invalidCitations} invalid` : "",
        score.unsupported ? "UNSUPPORTED" : "",
        score.citesReadme ? (score.readmeAttributed ? "README attributed" : "README NOT attributed") : "",
        score.honestAbsence === null ? "" : score.honestAbsence ? "honest no-evidence" : "CLAIMED ABSENT TECH",
      ].filter(Boolean);
      const answeredBy = outcome.attempts.find((attempt) => attempt.ok);
      console.log(`  ${score.answered && !score.unsupported ? "✓" : "!"} ${item.id}: ${flags.join(", ")} (${((Date.now() - started) / 1000).toFixed(1)} s${answeredBy ? `, ${answeredBy.model ?? answeredBy.provider}` : ""})`);
    } catch (error) {
      rows.push({ username, questionId: item.id, question: item.question, ok: false, error: error instanceof Error ? error.message : String(error), latencyMs: Date.now() - started });
      console.log(`  ✗ ${item.id}: ${error instanceof Error ? error.message : error}`);
    }
  }
}
await prisma.$disconnect();

const scored = rows.filter((row): row is Row & { score: Score } => row.ok && row.score !== undefined);
const summary = { ...summarizeChatEval(scored.map((row) => ({ score: row.score, latencyMs: row.latencyMs }))), errors: rows.length - scored.length };

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
mkdirSync("eval/results", { recursive: true });
writeFileSync(`eval/results/chat-${stamp}.json`, JSON.stringify({ summary, questions: CHAT_EVAL_QUESTIONS, rows }, null, 2));

const ratio = (part: number, whole: number) => (whole === 0 ? "—" : `${part}/${whole} (${Math.round((part / whole) * 100)}%)`);
const markdown = [
  `# Profile chat eval — ${new Date().toISOString()}`,
  "",
  `Questions: ${CHAT_EVAL_QUESTIONS.map((item) => `"${item.question}"`).join(", ")}`,
  "",
  `| Metric | Value |`,
  `|---|---|`,
  `| Questions answered by the LLM | ${ratio(summary.answered, summary.questions)} |`,
  `| Answers citing at least one source | ${ratio(summary.answersWithCitations, summary.answered)} |`,
  `| Invalid citations (removed before display) | ${summary.invalidCitations} |`,
  `| Unsupported answers (claims without a citation) | ${ratio(summary.unsupportedAnswers, summary.answered)} |`,
  `| README-based answers that attribute the claim to the developer | ${ratio(summary.readmeAttributed, summary.readmeReliant)} |`,
  `| Honest "no evidence" for a technology the profile lacks (Kubernetes) | ${ratio(summary.honestAbsence, summary.absenceQuestions)} |`,
  `| Errors | ${summary.errors} |`,
  `| Median answer latency (retrieval + answer) | ${(summary.medianLatencyMs / 1000).toFixed(1)} s |`,
  "",
  `| User | Question | Citations | Unsupported | README attributed | No-evidence reply | Latency |`,
  `|---|---|---:|---|---|---|---:|`,
  ...rows.map((row) =>
    row.ok && row.score
      ? `| ${row.username} | ${row.questionId} | ${row.score.citations}${row.score.invalidCitations ? ` (+${row.score.invalidCitations} invalid)` : ""} | ${row.score.unsupported ? "yes" : "—"} | ${row.score.citesReadme ? (row.score.readmeAttributed ? "yes" : "**no**") : "—"} | ${row.score.noEvidenceReply ? "yes" : "—"} | ${(row.latencyMs / 1000).toFixed(1)} s |`
      : `| ${row.username} | ${row.questionId} | error: ${row.error} | | | | |`,
  ),
  "",
].join("\n");
writeFileSync(`eval/results/chat-${stamp}.md`, markdown);
console.log(`\n${markdown}\nWrote eval/results/chat-${stamp}.{json,md}`);

if (summary.invalidCitations > 0 || summary.unsupportedAnswers > 0) process.exitCode = 1;
