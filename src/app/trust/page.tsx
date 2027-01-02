import { RECRUITER_LINK_DAYS } from "@/lib/recruiter-brief";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Metadata } from "next";
import Link from "next/link";
import { Lab } from "@/components/trust/lab";
import { DataLedger, Evals, Guardrails, ScoreAnatomy, SectionHeading } from "@/components/trust/sections";
import { AppShell } from "@/components/shell/app-shell";
import { CountUp } from "@/components/ui/count-up";
import demoReport from "@/demo/demo-report";
import { SCORING_VERSION } from "@/engine";
import { TECH_RULES } from "@/engine/rules";
import { PARTIAL_TTL_MS, RULES_TTL_MS } from "@/lib/analysis-cache";
import { getSessionUser } from "@/lib/auth";
import { getCacheEnv } from "@/lib/env";
import { latestEvals } from "@/lib/eval-summary";
import { MILESTONES_TTL_MS } from "@/lib/milestones-cache";
import { PROOF_TTL_MS } from "@/lib/proof-cache";
import { RESUME_CLAIMS_TTL_MS } from "@/lib/resume-claims-cache";
import { RESUME_LINES_TTL_MS } from "@/lib/resume-lines-cache";
import { analysisResultSchema, ROADMAPS_PER_USER } from "@/lib/schemas";
import { REPO_URL, retentionRows } from "@/lib/trust";
import { VIVA_TTL_MS } from "@/lib/viva-cache";
import { XRAY_TTL_MS } from "@/lib/xray-cache";

export const metadata: Metadata = {
  title: "Trust: try to fool it",
  description: "Build a fake repository and watch DevPulse's real scoring engine refuse to count it. How the score works, what the AI may and may not do, eval results, and what's stored.",
};

const demo = analysisResultSchema.parse(demoReport);

/** The committed eval results (read once per server instance). */
let evalCache: ReturnType<typeof latestEvals> | null = null;
function readEvals() {
  evalCache ??= readEvalFiles();
  return evalCache;
}

function readEvalFiles() {
  const dir = path.join(process.cwd(), "eval/results");
  try {
    return latestEvals(
      readdirSync(dir)
        .filter((name) => name.endsWith(".json"))
        .map((name) => {
          try {
            return { name, json: JSON.parse(readFileSync(path.join(dir, name), "utf8")) as unknown };
          } catch {
            return { name, json: null };
          }
        }),
    );
  } catch {
    return [];
  }
}

let testCache: { unit: number; e2e: number } | null | undefined;
function countTests() {
  if (testCache === undefined) testCache = countTestFiles();
  return testCache;
}

/** Tests counted from source: e2e exactly, unit as a floor (parameterised tests expand at run time). */
function countTestFiles() {
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(dir, entry.name);
      return entry.isDirectory() ? walk(full) : /\.test\.tsx?$/.test(entry.name) ? [full] : [];
    });
  try {
    const unit = walk(path.join(process.cwd(), "src")).reduce((sum, file) => sum + (readFileSync(file, "utf8").match(/^\s*(?:it|test)(?:\.(?:each|skip|only)\([^\n]*?\))?\(/gm)?.length ?? 0), 0);
    const e2eDir = path.join(process.cwd(), "e2e");
    const e2e = readdirSync(e2eDir)
      .filter((name) => name.endsWith(".spec.ts") && name !== "screenshots.spec.ts")
      .reduce((sum, name) => sum + (readFileSync(path.join(e2eDir, name), "utf8").match(/^\s*test\(/gm)?.length ?? 0), 0);
    return { unit: Math.floor(unit / 10) * 10, e2e };
  } catch {
    return null;
  }
}

export default async function TrustPage() {
  const user = await getSessionUser();
  const evals = readEvals();
  const tests = countTests();
  const signals = demo.scoring.categories.reduce((sum, category) => sum + category.signals.length, 0);
  const retention = retentionRows({
    analysisAiHours: getCacheEnv().ANALYSIS_CACHE_TTL_HOURS,
    analysisRulesMs: RULES_TTL_MS,
    analysisPartialMs: PARTIAL_TTL_MS,
    proofMs: PROOF_TTL_MS,
    xrayMs: XRAY_TTL_MS,
    vivaMs: VIVA_TTL_MS,
    milestonesMs: MILESTONES_TTL_MS,
    resumeClaimsMs: RESUME_CLAIMS_TTL_MS,
    resumeLinesMs: RESUME_LINES_TTL_MS,
    roadmapsPerUser: ROADMAPS_PER_USER,
    recruiterLinkDays: RECRUITER_LINK_DAYS,
  });
  const stats = [
    { value: TECH_RULES.length, label: "technologies detected from files" },
    { value: signals, label: "score signals, each with evidence" },
    ...(tests ? [{ value: tests.unit, label: "unit tests", plus: true }, { value: tests.e2e, label: "end-to-end tests" }] : []),
    { value: evals.length, label: "AI evals, results committed" },
  ];

  return (
    <>
      <AppShell user={user} mainClassName="space-y-20">
        <header>
          <p className="rise-in text-sm font-medium text-primary">Open methodology</p>
          <h1 className="rise-in mt-3 max-w-4xl text-balance text-5xl font-semibold tracking-[-0.035em] [animation-delay:80ms] sm:text-6xl">
            Don&apos;t trust the score. Try to fool it.
          </h1>
          <p className="mt-4 max-w-2xl text-lg text-muted-foreground">
            DevPulse only counts what code proves: dependencies, config files, workflows, commits. Below is the real scoring engine, running in your browser.
            Give it a fake repository and see what it believes.
          </p>
          <ul className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-5" data-testid="trust-stats">
            {stats.map((stat) => (
              <li key={stat.label} className="rounded-lg border border-border bg-card p-4 shadow-card">
                <p className="text-3xl font-semibold tracking-tight tabular-nums">
                  <CountUp value={stat.value} />
                  {"plus" in stat && stat.plus ? "+" : ""}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">{stat.label}</p>
              </li>
            ))}
          </ul>
        </header>

        <section aria-labelledby="lab-heading" className="space-y-6">
          <SectionHeading id="lab-heading" eyebrow="01 · The lab" title="Try to fool the engine">
            Pick an attack, or edit the repo yourself. The verdict comes from <code className="font-mono text-sm">analyzeProfile</code>, scoring version{" "}
            {SCORING_VERSION}: the{" "}
            <a href={`${REPO_URL}/tree/main/src/engine`} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-foreground">
              same code
            </a>{" "}
            that scores real profiles.
          </SectionHeading>
          <Lab />
        </section>

        <section aria-labelledby="score-heading" className="space-y-6">
          <SectionHeading id="score-heading" eyebrow="02 · The score" title="Six categories, 100 points, all from structure">
            Every point needs evidence you can click through to in a report. README text and topics are shown as mentions, never scored. Forks and empty repos count
            for nothing; tutorials and repos mostly written by others are discounted, with the reason shown.
          </SectionHeading>
          <ScoreAnatomy categories={demo.scoring.categories} />
        </section>

        <section aria-labelledby="ai-heading" className="space-y-6">
          <SectionHeading id="ai-heading" eyebrow="03 · The AI" title="The AI writes. Code checks.">
            The developer score comes from the scoring engine. DevPulse checks the AI output and treats text from profiles and forms as untrusted input. Each check links to the file that implements it.
          </SectionHeading>
          <Guardrails />
        </section>

        <section id="viva-preview" aria-labelledby="viva-preview-heading" className="space-y-5 rounded-2xl border border-border bg-card p-6 sm:p-8">
          <h2 id="viva-preview-heading" className="font-display text-3xl">Code viva preview</h2>
          <p className="max-w-2xl text-muted-foreground">
            Try a question from a sample excerpt. In a live viva, the report links each excerpt to its repository and shows what is known about authorship.
          </p>
          <pre tabIndex={0} role="region" aria-label="Sample code excerpt" className="overflow-x-auto rounded-lg border border-border bg-muted p-4 text-sm"><code>{`function warningCount(events: { severity: string }[]) {
  return events.filter((event) => event.severity === "warning").length;
}`}</code></pre>
          <p className="font-medium">What does this return for two warnings and one error? What does it return for an empty array?</p>
          <details className="rounded-lg border border-border p-4">
            <summary className="cursor-pointer font-medium">See example answers and grading</summary>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-muted-foreground">
              <li><strong>Correct.</strong> “Two and zero. Only warning entries survive the filter.” This gives both results and explains the condition.</li>
              <li><strong>Partial.</strong> “Two because errors are excluded.” This explains the filter and omits the empty case.</li>
              <li><strong>Incorrect.</strong> “Three and one.” Neither result follows from the filtered array length.</li>
              <li><strong>Skipped.</strong> A blank answer adds zero to the overall session score.</li>
            </ul>
          </details>
        </section>

        <section aria-labelledby="evals-heading" className="space-y-6">
          <SectionHeading id="evals-heading" eyebrow="04 · The evidence" title="Evals, with the bad runs left in">
            Each AI feature is tested against real profiles or labelled resumes through the real pipeline. The latest committed results, read when this page was
            built:
          </SectionHeading>
          <Evals cards={evals} />
        </section>

        <section aria-labelledby="data-heading" className="space-y-6">
          <SectionHeading id="data-heading" eyebrow="05 · Your data" title="What's kept, and for how long">
            These periods come from the same constants the code uses.
          </SectionHeading>
          <DataLedger rows={retention} />
        </section>

        <section className="rounded-2xl border border-border bg-card p-6 sm:p-8">
          <h2 className="font-display text-3xl">Found a way to fool it?</h2>
          <p className="mt-2 max-w-2xl text-muted-foreground">
            That&apos;s a bug worth fixing.{" "}
            <a href={`${REPO_URL}/issues/new?title=${encodeURIComponent("Fooled the engine: ")}`} target="_blank" rel="noreferrer" className="text-primary underline underline-offset-2">
              Open an issue
            </a>{" "}
            with the repo you built, or <Link href="/" className="text-primary underline underline-offset-2">analyze a real profile</Link>.
          </p>
        </section>
      </AppShell>
    </>
  );
}
