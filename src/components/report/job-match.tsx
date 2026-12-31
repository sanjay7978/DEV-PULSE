"use client";

import { Briefcase, ChevronDown, CircleCheck, CircleDashed, CircleHelp, CircleMinus, FileText, LoaderCircle, RotateCcw } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { ResumeInput, useResumeInput } from "@/components/resume/resume-input";
import { MakeRoadmapButton } from "@/components/roadmap/make-roadmap-button";
import { ThreeWayResult } from "@/components/three-way/three-way-result";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  apiErrorSchema,
  JOB_DESCRIPTION_MAX,
  JOB_DESCRIPTION_MIN,
  type JobMatchResult,
  jobMatchResultSchema,
  type RequirementMatch,
  type ThreeWayMatchResult,
  threeWayMatchResultSchema,
} from "@/lib/schemas";
import { OPEN_THREE_WAY_EVENT } from "@/lib/report-tabs";
import { SAMPLE_JOB } from "@/lib/sample-texts";
import { SampleNote } from "./sample-note";
import { ScoreGauge } from "./score-gauge";

type State =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "done"; result: JobMatchResult }
  | { status: "three-way"; result: ThreeWayMatchResult; form: FormData };

async function errorMessage(response: Response, fallback: string): Promise<string> {
  const error = apiErrorSchema.safeParse(await response.json().catch(() => null));
  return error.success ? error.data.error.message : fallback;
}

const SOURCE_LABELS: Record<JobMatchResult["source"], string> = {
  gemini: "Google Gemini",
  openrouter: "OpenRouter",
  rules: "DevPulse keyword rules (no AI)",
};

const STATUS: Record<RequirementMatch["status"], { label: string; icon: typeof CircleCheck; className: string }> = {
  demonstrated: { label: "Demonstrated", icon: CircleCheck, className: "text-primary" },
  mentioned: { label: "Mentioned only", icon: CircleDashed, className: "text-warning" },
  "no-evidence": { label: "No public evidence", icon: CircleMinus, className: "text-danger" },
  "not-assessable": { label: "Not assessable from GitHub", icon: CircleHelp, className: "text-subtle-foreground" },
};

function RequirementRow({ match, owner }: { match: RequirementMatch; owner: string }) {
  const status = STATUS[match.status];
  const Icon = status.icon;
  return (
    <li className="flex gap-3 py-3 first:pt-0 last:pb-0" data-status={match.status}>
      <Icon aria-hidden="true" className={cn("mt-0.5 size-4 shrink-0", status.className)} />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
          <span className="font-medium">{match.name}</span>
          {match.matchedAs && match.matchedAs.toLowerCase() !== match.name.toLowerCase() && (
            <span className="text-xs text-subtle-foreground">→ {match.matchedAs}</span>
          )}
          <span className={cn("ml-auto text-xs", status.className)}>{status.label}</span>
        </p>
        <p className="mt-0.5 text-xs text-muted-foreground">{match.note}</p>
        {match.repos.length > 0 && (
          <p className="mt-1 flex flex-wrap gap-x-2.5 gap-y-1">
            {match.repos.map((repo) => (
              <a
                key={repo}
                href={`https://github.com/${owner}/${repo}`}
                target="_blank"
                rel="noreferrer"
                className="font-mono text-xs text-muted-foreground underline decoration-border-strong underline-offset-2 hover:text-primary"
              >
                {repo}
              </a>
            ))}
          </p>
        )}
      </div>
    </li>
  );
}

function RequirementList({ title, matches, owner, Sub }: { title: string; matches: RequirementMatch[]; owner: string; Sub: "h3" | "h4" }) {
  if (matches.length === 0) return null;
  return (
    <div>
      <Sub className="text-sm font-semibold">
        {title} · {matches.length}
      </Sub>
      <ul className="mt-3 divide-y divide-border">
        {matches.map((match) => (
          <RequirementRow key={`${match.importance}-${match.name}`} match={match} owner={owner} />
        ))}
      </ul>
    </div>
  );
}

/**
 * Paste a job description; see which requirements this profile's code
 * evidences. `sample` (the landing page) starts with an example and runs in
 * the browser, without the resume step or the roadmap button.
 */
export function JobMatch({ username, owner, headingLevel, sample }: { username: string; owner: string; headingLevel: "h2" | "h3"; sample?: { signedIn: boolean } }) {
  const [text, setText] = useState(sample ? SAMPLE_JOB : "");
  const [state, setState] = useState<State>({ status: "idle" });
  const resume = useResumeInput();
  const [withResume, setWithResume] = useState(false);
  const resumeToggle = useRef<HTMLButtonElement>(null);
  const Heading = headingLevel;
  const Sub = headingLevel === "h2" ? "h3" : "h4";
  const length = text.trim().length;
  const valid = length >= JOB_DESCRIPTION_MIN && length <= JOB_DESCRIPTION_MAX;
  const threeWay = withResume && resume.touched;
  const loading = state.status === "loading";

  // ⌘K "Three-way match": open the resume step and bring the form into view.
  useEffect(() => {
    const open = () => {
      setWithResume(true);
      setState((current) => (current.status === "loading" ? current : { status: "idle" }));
      requestAnimationFrame(() => resumeToggle.current?.scrollIntoView({ block: "center" }));
    };
    window.addEventListener(OPEN_THREE_WAY_EVENT, open);
    return () => window.removeEventListener(OPEN_THREE_WAY_EVENT, open);
  }, []);

  async function matchThreeWay() {
    if (!resume.ready) {
      setState({ status: "error", message: "Add more of the resume: paste the whole thing, or upload the PDF." });
      return;
    }
    const form = new FormData();
    form.set("username", username);
    form.set("jobDescription", text);
    resume.appendTo(form);
    setState({ status: "loading" });
    try {
      const response = await fetch("/api/three-way-match", { method: "POST", body: form });
      if (!response.ok) {
        setState({ status: "error", message: await errorMessage(response, "Couldn't match this job and resume. Please try again.") });
        return;
      }
      const result = threeWayMatchResultSchema.safeParse(await response.json().catch(() => null));
      // The JD isn't needed again; suggested resume lines reuse the resume and username.
      form.delete("jobDescription");
      setState(result.success ? { status: "three-way", result: result.data, form } : { status: "error", message: "The server returned an invalid response." });
    } catch {
      setState({ status: "error", message: "Network error. Please try again." });
    }
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid) return;
    if (threeWay) {
      await matchThreeWay();
      return;
    }
    setState({ status: "loading" });
    if (sample) {
      try {
        const { runSampleJob } = await import("@/lib/sample-tools");
        setState({ status: "done", result: await runSampleJob(text) });
      } catch {
        setState({ status: "error", message: "Couldn't load the sample. Check your connection and try again." });
      }
      return;
    }
    try {
      const response = await fetch("/api/job-match", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, jobDescription: text }),
      });
      const data: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const error = apiErrorSchema.safeParse(data);
        setState({ status: "error", message: error.success ? error.data.error.message : "Couldn't match this job. Please try again." });
        return;
      }
      const result = jobMatchResultSchema.safeParse(data);
      setState(result.success ? { status: "done", result: result.data } : { status: "error", message: "The server returned an invalid response." });
    } catch {
      setState({ status: "error", message: "Network error. Please try again." });
    }
  }

  return (
    <section aria-labelledby="job-match-heading" data-three-way={sample ? undefined : ""}>
      <Heading id="job-match-heading" className="mb-4 text-base font-semibold tracking-tight">
        Match against a job
      </Heading>

      {state.status === "three-way" ? (
        <ThreeWayResult result={state.result} form={state.form} jobDescription={text} onReset={() => setState({ status: "idle" })} />
      ) : state.status !== "done" ? (
        <form onSubmit={onSubmit} data-print-hide>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Paste a job description. Each requirement is checked against this profile&apos;s code evidence, with the repositories that show it.
            {sample ? " Edit the example or paste your own." : " The job description itself is never stored."}
          </p>
          <label htmlFor="job-description" className="sr-only">
            Job description
          </label>
          <textarea
            id="job-description"
            value={text}
            onChange={(event) => setText(event.target.value)}
            disabled={loading}
            rows={8}
            maxLength={JOB_DESCRIPTION_MAX + 500}
            placeholder={"Requirements:\n- TypeScript and React\n- PostgreSQL\n- Experience with LLM APIs\n\nNice to have:\n- Docker"}
            className="mt-4 w-full rounded-md border border-input bg-card p-4 font-mono text-sm outline-none placeholder:text-subtle-foreground focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
          />
          {!sample && <div className="mt-4 rounded-xl border border-border">
            <button
              ref={resumeToggle}
              type="button"
              aria-expanded={withResume}
              aria-controls="three-way-resume"
              onClick={() => setWithResume((open) => !open)}
              disabled={loading}
              className="flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left text-sm hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
            >
              <FileText aria-hidden="true" className="size-4 shrink-0 text-primary" />
              <span className="flex-1">
                <span className="font-medium">Add your resume for a three-way match</span>
                <span className="block text-xs text-muted-foreground">Optional. See what your resume claims, what your code proves, and where they disagree.</span>
              </span>
              <ChevronDown aria-hidden="true" className={cn("size-4 shrink-0 transition-transform", withResume && "rotate-180")} />
            </button>
            {withResume && (
              <div id="three-way-resume" className="border-t border-border p-4">
                <ResumeInput state={resume} disabled={loading} idPrefix="three-way-resume" rows={8} />
                {resume.error && (
                  <p role="alert" className="mt-2 text-sm text-danger">
                    {resume.error}
                  </p>
                )}
                <p className="mt-3 text-xs text-muted-foreground">
                  Use the resume of @{username}. It isn&apos;t stored; contact details are removed before AI lists its claims, and every verdict comes from the code.
                </p>
              </div>
            )}
          </div>}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <span className={cn("font-mono text-xs tabular-nums", length > JOB_DESCRIPTION_MAX ? "text-danger" : "text-subtle-foreground")} aria-live="polite">
              {length.toLocaleString("en-US")} / {JOB_DESCRIPTION_MAX.toLocaleString("en-US")}
              {length > 0 && length < JOB_DESCRIPTION_MIN ? ` · at least ${JOB_DESCRIPTION_MIN}` : ""}
            </span>
            <Button type="submit" disabled={!valid || loading}>
              {loading ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : <Briefcase aria-hidden="true" className="size-4" />}
              {loading ? "Matching…" : threeWay ? "Match job, resume and GitHub" : "Match against this job"}
            </Button>
          </div>
          {state.status === "error" && (
            <p role="alert" className="mt-3 text-sm text-danger">
              {state.message}
            </p>
          )}
        </form>
      ) : (
        <Results result={state.result} owner={owner} Sub={Sub} canPlan={!sample} jobDescription={text} onReset={() => setState({ status: "idle" })} />
      )}
      {sample && (
        <div className="mt-6 border-t border-border pt-4">
          <SampleNote path="/dashboard" signedIn={sample.signedIn} adds="to match any profile, with AI reading the job, a resume beside it and a roadmap for the gaps." />
        </div>
      )}
    </section>
  );
}

function Results({ result, owner, Sub, canPlan, jobDescription, onReset }: { result: JobMatchResult; owner: string; Sub: "h3" | "h4"; canPlan: boolean; jobDescription: string; onReset: () => void }) {
  const plannable = canPlan && result.requirements.some((match) => match.status === "no-evidence" || match.status === "mentioned");
  const assessable = result.requirements.filter((match) => match.status !== "not-assessable");
  const required = assessable.filter((match) => match.importance === "required");
  const preferred = assessable.filter((match) => match.importance === "preferred");
  const notAssessable = result.requirements.filter((match) => match.status === "not-assessable");
  const gaps = required.filter((match) => match.status === "no-evidence").map((match) => match.name);

  return (
    <div>
      <div className="grid items-center gap-6 sm:grid-cols-[auto_1fr]">
        {result.fitScore !== null ? (
          <div className="flex flex-col items-center">
            <ScoreGauge score={result.fitScore} size={132} label="Job fit score" />
            <p className="mt-1 text-xs text-muted-foreground">Job fit</p>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">None of these requirements can be checked against GitHub.</p>
        )}
        <div>
          <p className="text-lg font-medium" data-testid="required-summary">
            {result.required.demonstrated} of {result.required.assessable} required skills demonstrated
          </p>
          {gaps.length > 0 ? (
            <p className="mt-1 text-sm text-muted-foreground">
              No public evidence for: <span className="text-foreground">{gaps.join(", ")}</span>. Worth asking about in the interview: public GitHub
              rarely shows everything.
            </p>
          ) : (
            <p className="mt-1 text-sm text-muted-foreground">Every assessable required skill has at least some public evidence.</p>
          )}
          <div className="mt-4 flex flex-wrap items-start gap-2">
            {plannable && (
              <MakeRoadmapButton
                username={result.username}
                jobDescription={jobDescription}
                source="job"
                requirements={result.requirements.map((match) => ({ name: match.name, kind: match.kind, importance: match.importance, onResume: false }))}
              />
            )}
            <Button type="button" variant="outline" size="sm" onClick={onReset} data-print-hide>
              <RotateCcw aria-hidden="true" className="size-4" />
              Try another job
            </Button>
          </div>
        </div>
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-2">
        <RequirementList title="Required" matches={required} owner={owner} Sub={Sub} />
        <div className="space-y-8">
          <RequirementList title="Preferred" matches={preferred} owner={owner} Sub={Sub} />
          <RequirementList title="Not assessable from GitHub" matches={notAssessable} owner={owner} Sub={Sub} />
        </div>
      </div>

      <p className="mt-6 text-xs text-subtle-foreground">
        Requirements extracted by {SOURCE_LABELS[result.source]}
        {result.droppedRequirements > 0 ? ` (${result.droppedRequirements} not found in the text and removed)` : ""}. The match itself is
        deterministic: it uses the same code evidence as the score, and job fit counts demonstrated skills fully and README mentions at a quarter.
      </p>
    </div>
  );
}
