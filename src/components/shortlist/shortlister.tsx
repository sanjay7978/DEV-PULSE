"use client";

import Image from "next/image";
import { ChevronDown, CircleAlert, Download, ListOrdered, LoaderCircle } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ROLE_IDS, ROLE_PRESETS, type RoleId } from "@/engine/roles";
import { partialCaption } from "@/lib/partial-score";
import { AnalyzeError, requestAnalysis } from "@/lib/analyze-client";
import {
  apiErrorSchema,
  JOB_DESCRIPTION_MAX,
  JOB_DESCRIPTION_MIN,
  type JobRequirement,
  type JobRequirementsResult,
  jobRequirementsResultSchema,
} from "@/lib/schemas";
import { type CandidateState, parseUsernames, type RankedCandidate, rankShortlist, SHORTLIST_MAX, toCsv } from "@/lib/shortlist";
import { cn } from "@/lib/utils";

const CONCURRENCY = 2;

const STAGE_TEXT: Record<string, string> = {
  fetching: "Fetching repositories",
  detecting: "Detecting technologies",
  scoring: "Scoring",
  insights: "Finishing",
};

const SOURCE_LABELS: Record<JobRequirementsResult["source"], string> = {
  gemini: "Google Gemini",
  openrouter: "OpenRouter",
  rules: "keyword rules (no AI)",
};

type JobState = { status: "none" } | { status: "loading" } | { status: "error"; message: string } | { status: "done"; result: JobRequirementsResult };

async function fetchRequirements(jobDescription: string): Promise<JobRequirementsResult> {
  const response = await fetch("/api/job-requirements", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jobDescription }),
  }).catch(() => null);
  if (!response) throw new Error("Network error while reading the job description.");
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = apiErrorSchema.safeParse(data);
    throw new Error(error.success ? error.data.error.message : "Couldn't read the job description.");
  }
  const parsed = jobRequirementsResultSchema.safeParse(data);
  if (!parsed.success) throw new Error("The server returned an invalid response.");
  return parsed.data;
}

function RoleSelector({ role, onChange }: { role: RoleId; onChange: (role: RoleId) => void }) {
  return (
    <div role="radiogroup" aria-label="Profile score for role" className="flex rounded-md border border-border bg-card p-0.5 text-xs">
      {ROLE_IDS.map((id) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={role === id}
          onClick={() => onChange(id)}
          className={cn("rounded px-3 py-1.5 font-medium transition-colors", role === id ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground")}
        >
          {ROLE_PRESETS[id].label}
        </button>
      ))}
    </div>
  );
}

function CandidateRow({ row, role, hasJob }: { row: RankedCandidate; role: RoleId; hasJob: boolean }) {
  const columns = hasJob ? 6 : 5;
  if (row.status !== "done" || !row.report) {
    return (
      <tr data-status={row.status} className="border-b border-border last:border-b-0">
        <td className="px-4 py-3 font-mono text-sm text-subtle-foreground">—</td>
        <td className="px-4 py-3 font-mono text-sm">@{row.username}</td>
        <td colSpan={columns - 2} className="px-4 py-3 text-sm">
          {row.status === "error" ? (
            <span className="inline-flex items-center gap-2 text-danger">
              <CircleAlert aria-hidden="true" className="size-4 shrink-0" />
              {row.message}
            </span>
          ) : (
            <span className="inline-flex items-center gap-2 text-muted-foreground">
              {row.status === "running" && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
              {row.status === "running" ? (row.stage ? STAGE_TEXT[row.stage] ?? "Analyzing" : "Starting") : "Queued"}
            </span>
          )}
        </td>
      </tr>
    );
  }

  const { profile } = row.report;
  return (
    <tr data-status="done" className="border-b border-border align-top last:border-b-0">
      <td className="px-4 py-4 font-display text-3xl leading-none text-primary">{row.rank ?? <span className="font-mono text-sm text-subtle-foreground">—</span>}</td>
      <td className="px-4 py-4">
        <div className="flex items-center gap-3">
          <Image src={profile.avatarUrl} alt="" width={40} height={40} className="size-10 shrink-0 rounded-md border border-border bg-muted object-cover" />
          <div className="min-w-0">
            <a href={`/report/${profile.username.toLowerCase()}`} className="block truncate text-sm font-semibold hover:text-primary">
              {profile.name ?? profile.username}
            </a>
            <span className="font-mono text-xs text-muted-foreground">@{profile.username}</span>
          </div>
        </div>
      </td>
      {hasJob && (
        <td className="px-4 py-4">
          {row.fit && row.fit.fitScore !== null ? (
            <>
              <span className="font-mono text-xl tabular-nums" data-testid="fit">
                {row.fit.fitScore}
              </span>
              <span className="block text-xs text-muted-foreground">
                {row.fit.demonstrated}/{row.fit.assessable} required
              </span>
              {row.report.partial && <span className="block text-xs text-warning">GitHub didn&apos;t return everything, so evidence may be missing</span>}
              {row.fit.gaps.length > 0 && (
                <span className="mt-1.5 flex flex-wrap gap-1">
                  {row.fit.gaps.slice(0, 3).map((gap) => (
                    <Badge key={gap} variant="warning">
                      {gap}
                    </Badge>
                  ))}
                </span>
              )}
            </>
          ) : (
            <span className="text-xs text-muted-foreground">Not assessable</span>
          )}
        </td>
      )}
      <td className="px-4 py-4">
        <span className="font-mono text-sm tabular-nums text-muted-foreground">{role === "general" ? row.score : row.roleScore}</span>
        {role !== "general" && <span className="block text-xs text-subtle-foreground">General {row.score}</span>}
        {row.report?.partial && <span className="block text-xs text-warning">{partialCaption(row.report.partial)}</span>}
      </td>
      <td className="px-4 py-4">
        <span className="flex flex-wrap gap-1">
          {(row.technologies ?? []).map((name) => (
            <Badge key={name} variant="accent">
              {name}
            </Badge>
          ))}
        </span>
      </td>
      <td className="px-4 py-4 text-right">
        <a href={`/report/${profile.username.toLowerCase()}`} className="text-sm text-primary underline-offset-2 hover:underline">
          Report
        </a>
      </td>
    </tr>
  );
}

/** Rank up to ten developers by the evidence for one job, or list them unranked without one, and export the result. */
export function Shortlister({ initialUsernames = "", initialRole = "general" }: { initialUsernames?: string; initialRole?: RoleId }) {
  const [text, setText] = useState(initialUsernames);
  const [jobOpen, setJobOpen] = useState(true);
  const [jobText, setJobText] = useState("");
  const [role, setRole] = useState<RoleId>(initialRole);
  const [candidates, setCandidates] = useState<CandidateState[]>([]);
  const [job, setJob] = useState<JobState>({ status: "none" });
  const [notice, setNotice] = useState<string | null>(null);
  const runId = useRef(0);

  const parsed = useMemo(() => parseUsernames(text), [text]);
  const jobLength = jobText.trim().length;
  const jobValid = jobLength >= JOB_DESCRIPTION_MIN && jobLength <= JOB_DESCRIPTION_MAX;
  const willRank = jobOpen && jobValid;
  const running = candidates.some((candidate) => candidate.status === "queued" || candidate.status === "running") || job.status === "loading";
  const requirements: JobRequirement[] | null = job.status === "done" ? job.result.requirements : null;
  const ranked = useMemo(() => rankShortlist(candidates, { role, requirements }), [candidates, role, requirements]);
  const hasJob = requirements !== null;
  const finished = ranked.filter((row) => row.status === "done").length;

  const updateRole = (next: RoleId) => {
    setRole(next);
    const url = new URL(window.location.href);
    if (next === "general") url.searchParams.delete("role");
    else url.searchParams.set("role", next);
    window.history.replaceState(null, "", url);
  };

  const run = useCallback(async (usernames: string[], jobDescription: string | null) => {
    const id = ++runId.current;
    setNotice(null);
    setCandidates(usernames.map((username) => ({ username, status: "queued" })));
    const url = new URL(window.location.href);
    url.searchParams.set("u", usernames.join(","));
    window.history.replaceState(null, "", url);

    const set = (username: string, next: CandidateState) =>
      id === runId.current && setCandidates((current) => current.map((candidate) => (candidate.username === username ? next : candidate)));

    // One extraction for the whole shortlist; matching then happens in the browser.
    if (jobDescription) {
      setJob({ status: "loading" });
      fetchRequirements(jobDescription)
        .then((result) => id === runId.current && setJob({ status: "done", result }))
        .catch((error: unknown) => id === runId.current && setJob({ status: "error", message: error instanceof Error ? error.message : "Couldn't read the job description." }));
    } else {
      setJob({ status: "none" });
    }

    const queue = [...usernames];
    let stopped = false;
    const worker = async () => {
      while (queue.length > 0 && !stopped && id === runId.current) {
        const username = queue.shift()!;
        set(username, { username, status: "running", stage: null });
        try {
          // Rules-only: ranking never needs AI insights, so the free AI quota is kept for reports and chat.
          const report = await requestAnalysis(username, (stage) => set(username, { username, status: "running", stage }), { insights: "rules" });
          set(username, { username, status: "done", report });
        } catch (error) {
          const analyzeError = error instanceof AnalyzeError ? error : new AnalyzeError("Analysis failed. Please try again.", "BAD_RESPONSE");
          set(username, { username, status: "error", message: analyzeError.message });
          if (analyzeError.code === "RATE_LIMITED" || analyzeError.code === "UNAUTHORIZED") {
            stopped = true;
            for (const rest of queue.splice(0)) set(rest, { username: rest, status: "error", message: "Skipped: " + (analyzeError.code === "RATE_LIMITED" ? "hourly analysis limit reached" : "session expired") });
            if (id === runId.current) setNotice(analyzeError.message);
          }
        }
      }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  }, []);

  // Re-open a shortlist from its URL (?u=a,b,c).
  const autoRan = useRef(false);
  useEffect(() => {
    if (autoRan.current || !initialUsernames) return;
    autoRan.current = true;
    const { usernames } = parseUsernames(initialUsernames);
    if (usernames.length > 0) void run(usernames, null);
  }, [initialUsernames, run]);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (parsed.usernames.length === 0 || running) return;
    void run(parsed.usernames, willRank ? jobText : null);
  }

  function downloadCsv() {
    const csv = toCsv(ranked, { role, hasJob, siteUrl: window.location.origin });
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `devpulse-shortlist-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-8">
      <form onSubmit={onSubmit} className="max-w-3xl space-y-4">
        <div>
          <label htmlFor="shortlist-usernames" className="text-sm font-medium">
            GitHub usernames
          </label>
          <textarea
            id="shortlist-usernames"
            value={text}
            onChange={(event) => setText(event.target.value)}
            disabled={running}
            rows={3}
            placeholder="octocat, torvalds, gaearon (or one per line, or github.com links)"
            className="mt-2 w-full rounded-md border border-input bg-card p-4 font-mono text-sm outline-none placeholder:text-subtle-foreground focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
          />
          <p className="mt-1.5 text-xs text-muted-foreground" aria-live="polite" data-testid="parse-summary">
            {parsed.usernames.length} of {SHORTLIST_MAX} profiles
            {parsed.invalid.length > 0 && <span className="text-danger"> · ignoring invalid: {parsed.invalid.join(", ")}</span>}
            {parsed.overLimit.length > 0 && <span className="text-warning"> · {parsed.overLimit.length} over the limit of {SHORTLIST_MAX}</span>}
          </p>
        </div>

        <div className="rounded-lg border border-border">
          <button
            type="button"
            onClick={() => setJobOpen((open) => !open)}
            aria-expanded={jobOpen}
            className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-medium"
          >
            <span>
              Job description <span className="font-normal text-muted-foreground">(needed to rank)</span>
            </span>
            <ChevronDown aria-hidden="true" className={cn("size-4 transition-transform", jobOpen && "rotate-180")} />
          </button>
          {jobOpen && (
            <div className="border-t border-border p-4">
              <label htmlFor="shortlist-job" className="sr-only">
                Job description
              </label>
              <textarea
                id="shortlist-job"
                value={jobText}
                onChange={(event) => setJobText(event.target.value)}
                disabled={running}
                rows={6}
                placeholder={"Requirements:\n- TypeScript and React\n- PostgreSQL\n\nNice to have:\n- Docker"}
                className="w-full rounded-md border border-input bg-card p-3 font-mono text-sm outline-none placeholder:text-subtle-foreground focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
              />
              <p className={cn("mt-1 font-mono text-xs tabular-nums", jobLength > JOB_DESCRIPTION_MAX ? "text-danger" : "text-subtle-foreground")}>
                {jobLength.toLocaleString("en-US")} / {JOB_DESCRIPTION_MAX.toLocaleString("en-US")}
                {jobLength > 0 && jobLength < JOB_DESCRIPTION_MIN ? ` · at least ${JOB_DESCRIPTION_MIN} to use it` : ""}. The job description is never stored.
              </p>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" size="lg" disabled={running || parsed.usernames.length === 0}>
            {running ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : <ListOrdered aria-hidden="true" className="size-4" />}
            {running
              ? willRank ? "Ranking…" : "Analyzing…"
              : `${willRank ? "Rank" : "Analyze"} ${parsed.usernames.length === 0 ? "" : `${parsed.usernames.length} `}${parsed.usernames.length === 1 ? "profile" : "profiles"}`}
          </Button>
          <p className="text-xs text-muted-foreground">Profiles analyzed in the last 24 hours are instant. New ones count toward your hourly analysis limit.</p>
        </div>
      </form>

      {candidates.length > 0 && (
        <section aria-labelledby="shortlist-results" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="shortlist-results" className="text-sm font-semibold">
              {hasJob ? "Ranking" : "Candidates"} · {finished} of {candidates.length} analyzed{hasJob ? " · by job fit" : " · not ranked"}
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <RoleSelector role={role} onChange={updateRole} />
              <Button type="button" variant="outline" size="sm" onClick={downloadCsv} disabled={finished === 0}>
                <Download aria-hidden="true" className="size-4" />
                Download CSV
              </Button>
            </div>
          </div>

          {job.status === "loading" && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
              Reading the job description…
            </p>
          )}
          {job.status === "error" && (
            <p role="alert" className="text-sm text-danger">
              {job.message} The candidates are listed without a ranking.
            </p>
          )}
          {notice && (
            <p role="alert" className="text-sm text-warning">
              {notice}
            </p>
          )}

          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <table className="w-full min-w-[720px] text-left">
              <thead className="border-b border-border">
                <tr className="text-sm font-semibold">
                  <th scope="col" className="px-4 py-3 font-normal">#</th>
                  <th scope="col" className="px-4 py-3 font-normal">Developer</th>
                  {hasJob && <th scope="col" className="px-4 py-3 font-normal">Job fit</th>}
                  <th scope="col" className="px-4 py-3 font-normal">{role === "general" ? "Profile score" : `${ROLE_PRESETS[role].label} score`}</th>
                  <th scope="col" className="px-4 py-3 font-normal">Top technologies</th>
                  <th scope="col" className="px-4 py-3 font-normal"><span className="sr-only">Report</span></th>
                </tr>
              </thead>
              <tbody>
                {ranked.map((row) => (
                  <CandidateRow key={row.username} row={row} role={role} hasJob={hasJob} />
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-subtle-foreground">
            {hasJob
              ? "Ranked by job fit, then by required skills shown in code; equal evidence shares a rank. A gap means the skill isn't visible in public code, not that the person lacks it."
              : "Listed in the order you entered them. Add a job description to rank them by the evidence for that job."}{" "}
            The profile score is never used to rank: it is general and hasn&apos;t been validated against human judgement. Don&apos;t reject anyone on this table alone.
            {job.status === "done" && ` Requirements extracted by ${SOURCE_LABELS[job.result.source]}${job.result.droppedRequirements > 0 ? ` (${job.result.droppedRequirements} not found in the text and removed)` : ""}.`}
          </p>
        </section>
      )}
    </div>
  );
}

