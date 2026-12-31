import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { analyzeProfile } from "@/engine";
import { fixPlan } from "@/engine/fix-plan";
import { partialRead } from "@/engine/partial";
import { actionSnapshot, belowMinimum, changeSince, parseInputs, renderSummary } from "@/lib/action-summary";
import { AppError } from "@/lib/errors";
import { setLogSink } from "@/lib/logger";
import { scoreSnapshotSchema, type ScoreSnapshot } from "@/lib/schemas";
import { fetchGitHubProfile } from "@/services/github/profile";

/**
 * Entry point of the GitHub Action. Bundled to action/dist/index.mjs by
 * `npm run action:build`; the bundle is committed, because Actions runs a
 * repository as it is. It only reads GitHub and writes to the runner.
 */

/** A runner has no 60 s request limit, so slow profiles get read in full. */
const FETCH_BUDGET_MS = 4 * 60_000;
const SAMPLES_DEADLINE_MS = 3 * 60_000;

/** Workflow commands are one line; unescaped text could start another command. */
const command = (name: string, text: string) => console.log(`::${name}::${text.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A")}`);

function append(file: string | undefined, text: string) {
  if (file) appendFileSync(file, text);
}

/** A missing or damaged snapshot only means there is nothing to compare with. */
function readSnapshot(path: string | undefined): ScoreSnapshot | null {
  if (!path || !existsSync(path)) return null;
  try {
    const parsed = scoreSnapshotSchema.safeParse(JSON.parse(readFileSync(path, "utf8")));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

async function main() {
  const { env } = process;
  setLogSink((_level, line) => command("debug", line));
  const { username, minScore } = parseInputs(env);

  const { profile } = await fetchGitHubProfile(username, { signal: AbortSignal.timeout(FETCH_BUDGET_MS), samplesDeadlineMs: SAMPLES_DEADLINE_MS });
  const now = new Date();
  const engine = analyzeProfile(profile, now);
  const plan = fixPlan(profile, now, engine);
  const partial = partialRead(profile, now, engine);

  const previous = readSnapshot(env.DEVPULSE_SNAPSHOT);
  const latest = actionSnapshot(engine, now);
  const change = partial ? null : changeSince(previous, latest);
  append(env.GITHUB_STEP_SUMMARY, renderSummary({ username: profile.login, repository: env.GITHUB_REPOSITORY ?? null, engine, plan, partial, previous, latest }));

  // A partial read never becomes the score to compare the next run with.
  const saved = Boolean(env.DEVPULSE_SNAPSHOT) && !partial;
  if (saved && env.DEVPULSE_SNAPSHOT) {
    mkdirSync(dirname(env.DEVPULSE_SNAPSHOT), { recursive: true });
    writeFileSync(env.DEVPULSE_SNAPSHOT, JSON.stringify(latest));
  }
  append(env.GITHUB_OUTPUT, `score=${engine.score}\nchange=${change ?? ""}\npartial=${partial !== null}\nsaved=${saved}\n`);

  console.log(`DevPulse: ${engine.score}/100 for @${profile.login}${change === null ? "" : ` (${change >= 0 ? "+" : ""}${change} since the last run)`}`);
  if (belowMinimum(engine.score, partial, minScore)) {
    command("error", `The DevPulse score is ${engine.score}, below the min-score of ${minScore}.`);
    process.exitCode = 1;
  }
}

main().catch((error: unknown) => {
  const hint = error instanceof AppError && error.code === "GITHUB_ORGANIZATION" ? " Set the username input to your own GitHub username." : "";
  command("error", `${error instanceof Error ? error.message : "DevPulse failed."}${hint}`);
  process.exitCode = 1;
});
