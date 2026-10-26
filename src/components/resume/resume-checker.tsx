"use client";

import { Check, FileText, LoaderCircle, ShieldCheck, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { ResumeCheckReport } from "@/components/resume/resume-check-result";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AnalyzeError, requestAnalysis } from "@/lib/analyze-client";
import { RESUME_TEXT_MIN } from "@/lib/resume-text";
import { apiErrorSchema, type ResumeCheckResult, resumeCheckResultSchema } from "@/lib/schemas";
import { cn } from "@/lib/utils";

const MAX_BYTES = 2 * 1024 * 1024;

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

/** Upload or paste a resume, pick the GitHub profile, and check one against the other. */
export function ResumeChecker({ initialUsername = "" }: { initialUsername?: string }) {
  const [mode, setMode] = useState<"upload" | "paste">("upload");
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState("");
  const [username, setUsername] = useState(initialUsername);
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ResumeCheckResult | null>(null);
  // The form behind the result, so suggested lines can be written for the same resume.
  const [checkedForm, setCheckedForm] = useState<FormData | null>(null);
  // A new check starts the suggested lines over, even for the same profile.
  const [checkCount, setCheckCount] = useState(0);
  const fileInput = useRef<HTMLInputElement>(null);

  const running = phase !== "idle";
  const ready = mode === "upload" ? file !== null : text.trim().length >= RESUME_TEXT_MIN;

  function pickFile(next: File | null) {
    setError(null);
    if (next && next.size > MAX_BYTES) {
      setError("Resumes are limited to 2 MB.");
      return;
    }
    if (next && next.type && next.type !== "application/pdf") {
      setError("Upload a PDF, or paste the resume text instead.");
      return;
    }
    setFile(next);
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setResult(null);
    const form = new FormData();
    if (username.trim()) form.set("username", username.trim());
    if (mode === "upload" && file) form.set("file", file);
    else form.set("text", text);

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
        <div role="tablist" aria-label="Resume input" className="inline-flex rounded-lg border border-border bg-muted p-1">
          {(["upload", "paste"] as const).map((option) => (
            <button
              key={option}
              type="button"
              role="tab"
              aria-selected={mode === option}
              onClick={() => setMode(option)}
              disabled={running}
              className={cn("rounded-md px-3 py-1.5 text-sm transition-colors", mode === option ? "bg-card font-medium shadow-sm" : "text-muted-foreground hover:text-foreground")}
            >
              {option === "upload" ? "Upload PDF" : "Paste text"}
            </button>
          ))}
        </div>

        {mode === "upload" ? (
          <div>
            <label htmlFor="resume-file" className="sr-only">
              Resume PDF
            </label>
            <div
              className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border-strong bg-card px-6 py-10 text-center"
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                pickFile(event.dataTransfer.files[0] ?? null);
              }}
            >
              {file ? <FileText aria-hidden="true" className="size-8 text-primary" /> : <Upload aria-hidden="true" className="size-8 text-muted-foreground" />}
              <p className="text-sm">{file ? <span className="font-medium">{file.name}</span> : "Drop a resume PDF here, or"}</p>
              <input
                ref={fileInput}
                id="resume-file"
                type="file"
                accept="application/pdf,.pdf"
                className="sr-only"
                onChange={(event) => pickFile(event.target.files?.[0] ?? null)}
                disabled={running}
              />
              <Button type="button" variant="outline" size="sm" onClick={() => fileInput.current?.click()} disabled={running}>
                {file ? "Choose another file" : "Choose a PDF"}
              </Button>
              <p className="text-xs text-subtle-foreground">PDF, up to 2 MB and 6 pages. Scanned images can&apos;t be read; paste the text instead.</p>
            </div>
          </div>
        ) : (
          <div>
            <label htmlFor="resume-text" className="text-sm font-medium">
              Resume text
            </label>
            <textarea
              id="resume-text"
              value={text}
              onChange={(event) => setText(event.target.value)}
              rows={12}
              disabled={running}
              placeholder="Paste the whole resume: skills, projects, experience…"
              className="mt-2 w-full rounded-md border border-input bg-card p-4 text-sm outline-none placeholder:text-subtle-foreground focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
            />
          </div>
        )}

        <div>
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
        </div>

        <p className="flex items-start gap-2 text-xs text-muted-foreground">
          <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
          The resume isn&apos;t stored. Email, phone, address and personal links are removed before AI reads it, and the AI only lists claims: every verdict comes
          from the GitHub evidence.
        </p>

        {error && <Alert>{error}</Alert>}

        <Button type="submit" disabled={running || !ready}>
          {running ? "Checking…" : "Check the resume"}
        </Button>

        {running && (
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

      {result && <ResumeCheckReport key={checkCount} result={result} form={checkedForm ?? undefined} />}
    </div>
  );
}
