"use client";

import { Check, LoaderCircle, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { ResumeCheckReport } from "@/components/resume/resume-check-result";
import { ResumeInput, useResumeInput } from "@/components/resume/resume-input";
import { SampleNote } from "@/components/report/sample-note";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AnalyzeError, requestAnalysis } from "@/lib/analyze-client";
import { SAMPLE_RESUME } from "@/lib/sample-texts";
import { apiErrorSchema, type ResumeCheckResult, resumeCheckResultSchema } from "@/lib/schemas";
import { cn } from "@/lib/utils";

type Phase = "idle" | "reading" | "analyzing" | "checking";
const STEPS: Array<{ phase: Exclude<Phase, "idle">; label: string }> = [
  { phase: "reading", label: "Reading the resume" },
  { phase: "analyzing", label: "Analyzing GitHub" },
  { phase: "checking", label: "Checking every claim" },
];

class CheckError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly username?: string,
  ) {
    super(message);
  }
}

async function postCheck(form: FormData): Promise<ResumeCheckResult> {
  let response: Response;
  try {
    response = await fetch("/api/resume-check", { method: "POST", body: form });
  } catch {
    throw new CheckError("Couldn't reach the server. Check your connection and try again.", "NETWORK_ERROR");
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const parsed = apiErrorSchema.safeParse(body);
    if (!parsed.success) throw new CheckError("Something went wrong. Please try again.", "BAD_RESPONSE");
    const details = parsed.data.error.details as { username?: unknown } | undefined;
    throw new CheckError(parsed.data.error.message, parsed.data.error.code, typeof details?.username === "string" ? details.username : undefined);
  }
  const parsed = resumeCheckResultSchema.safeParse(body);
  if (!parsed.success) throw new CheckError("The server sent an unexpected response.", "BAD_RESPONSE");
  return parsed.data;
}

/**
 * Upload or paste a resume, pick the GitHub profile, and check one against the
 * other. `sample` (the landing page) starts with an example and runs in the
 * browser against the sample report: no upload, no AI, no suggested lines.
 */
export function ResumeChecker({ initialUsername = "", sample }: { initialUsername?: string; sample?: { signedIn: boolean } }) {
  const resume = useResumeInput(sample ? SAMPLE_RESUME : "");
  const [username, setUsername] = useState(initialUsername);
  const [phase, setPhase] = useState<Phase>("idle");
  const [result, setResult] = useState<ResumeCheckResult | null>(null);
  // The form behind the result, so suggested lines can be written for the same resume.
  const [checkedForm, setCheckedForm] = useState<FormData | null>(null);
  // A new check starts the suggested lines over, even for the same profile.
  const [checkCount, setCheckCount] = useState(0);
  const { error, setError } = resume;

  const running = phase !== "idle";

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setResult(null);
    if (sample) {
      setPhase("checking");
      try {
        const { runSampleResume } = await import("@/lib/sample-tools");
        setResult(await runSampleResume(resume.text));
        setCheckCount((count) => count + 1);
      } catch {
        setError("Couldn't load the sample. Check your connection and try again.");
      } finally {
        setPhase("idle");
      }
      return;
    }
    const form = new FormData();
    if (username.trim()) form.set("username", username.trim());
    resume.appendTo(form);

    try {
      setPhase("reading");
      let outcome: ResumeCheckResult;
      try {
        outcome = await postCheck(form);
      } catch (caught) {
        // No stored report yet: analyze the profile (no AI quota needed), then check again.
        if (!(caught instanceof CheckError) || caught.code !== "REPORT_NOT_FOUND" || !caught.username) throw caught;
        setPhase("analyzing");
        await requestAnalysis(caught.username, undefined, { insights: "rules" });
        if (!form.get("username")) form.set("username", caught.username);
        setPhase("checking");
        outcome = await postCheck(form);
      }
      if (!username.trim() && outcome.detectedUsername) setUsername(outcome.detectedUsername);
      form.set("username", outcome.username);
      setCheckedForm(form);
      setCheckCount((count) => count + 1);
      setResult(outcome);
    } catch (caught) {
      setError(caught instanceof CheckError || caught instanceof AnalyzeError ? caught.message : "Something went wrong. Please try again.");
    } finally {
      setPhase("idle");
    }
  }

  return (
    <div className="space-y-10">
      <form onSubmit={onSubmit} className="max-w-3xl space-y-5" data-print-hide>
        <ResumeInput state={resume} disabled={running} pasteOnly={Boolean(sample)} />

        {!sample && <div>
          <label htmlFor="resume-username" className="text-sm font-medium">
            GitHub username
          </label>
          <Input
            id="resume-username"
            className="mt-2 sm:max-w-sm"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            placeholder="Optional if the resume links to GitHub"
            autoComplete="off"
            spellCheck={false}
            disabled={running}
          />
        </div>}

        {sample ? <SampleNote path="/resume-check" signedIn={sample.signedIn} adds="to check your own resume or PDF against any profile, with AI reading the claims." /> : <p className="flex items-start gap-2 text-xs text-muted-foreground">
          <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
          The resume isn&apos;t stored. Email, phone, address and personal links are removed before AI reads it, and the AI only lists claims: every verdict comes
          from the GitHub evidence.
        </p>}

        {error && <Alert>{error}</Alert>}

        <Button type="submit" disabled={running || !resume.ready}>
          {running ? "Checking…" : "Check the resume"}
        </Button>

        {running && !sample && (
          <ol className="space-y-2 text-sm" aria-live="polite">
            {STEPS.map((step, index) => {
              const current = STEPS.findIndex((item) => item.phase === phase);
              const done = index < current;
              return (
                <li key={step.phase} className={cn("flex items-center gap-2", index > current && "text-subtle-foreground")}>
                  {done ? <Check aria-hidden="true" className="size-4 text-primary" /> : index === current ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : <span className="size-4" />}
                  {step.label}
                </li>
              );
            })}
          </ol>
        )}
      </form>

      {result && <ResumeCheckReport key={checkCount} result={result} form={checkedForm ?? undefined} sample={Boolean(sample)} />}
    </div>
  );
}
