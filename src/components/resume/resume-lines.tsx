"use client";

import { Check, Copy, ExternalLink, PenLine, Sparkles } from "lucide-react";
import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { apiErrorSchema, type ResumeLine, type ResumeLinesResult, resumeLinesResultSchema } from "@/lib/schemas";

async function fetchLines(form: FormData): Promise<ResumeLinesResult> {
  let response: Response;
  try {
    response = await fetch("/api/resume-lines", { method: "POST", body: form });
  } catch {
    throw new Error("Couldn't reach the server. Check your connection and try again.");
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const parsed = apiErrorSchema.safeParse(body);
    throw new Error(parsed.success ? parsed.data.error.message : "Something went wrong. Please try again.");
  }
  const parsed = resumeLinesResultSchema.safeParse(body);
  if (!parsed.success) throw new Error("The server sent an unexpected response.");
  return parsed.data;
}

function LineCard({ item, username }: { item: ResumeLine; username: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    await navigator.clipboard.writeText(item.line).catch(() => undefined);
    setCopied(true);
    toast("Line copied");
    setTimeout(() => setCopied(false), 2_000);
  }
  return (
    <Card className="p-5" data-testid="resume-line">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h4 className="font-medium">{item.project}</h4>
        <a href={item.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground hover:underline">
          {username}/{item.repo}
          <ExternalLink aria-hidden="true" className="size-3" />
        </a>
      </div>
      {item.original && (
        <p className="mt-3 text-sm text-muted-foreground">
          <span className="mr-1.5 font-mono text-[11px] uppercase tracking-wider text-subtle-foreground">Now</span>
          {item.original}
        </p>
      )}
      <div className="mt-3 rounded-lg bg-primary-soft p-3">
        <p className="text-sm text-foreground" data-testid="suggested-line">
          <span className="mr-1.5 font-mono text-[11px] uppercase tracking-wider text-primary">Suggested</span>
          {item.line}
        </p>
      </div>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
        <ul className="flex flex-wrap gap-1.5" aria-label="Facts from GitHub this line uses">
          {item.facts.map((fact) => (
            <li key={fact.id} className="rounded-md bg-muted px-1.5 py-0.5 text-xs text-muted-foreground" data-testid="line-fact">
              {fact.text}
            </li>
          ))}
        </ul>
        <div className="flex items-center gap-2">
          {item.source === "template" && <span className="text-xs text-subtle-foreground">From a template</span>}
          <Button type="button" variant="outline" size="sm" onClick={copy} data-print-hide aria-label={`Copy the line for ${item.project}`}>
            {copied ? <Check aria-hidden="true" className="size-4" /> : <Copy aria-hidden="true" className="size-4" />}
            {copied ? "Copied" : "Copy"}
          </Button>
        </div>
      </div>
    </Card>
  );
}

/** "Suggested resume lines": on demand, one AI call, every line checked against the GitHub facts it shows. */
export function ResumeLines({ form, username }: { form: FormData; username: string }) {
  const [state, setState] = useState<"idle" | "loading" | "done">("idle");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ResumeLinesResult | null>(null);

  async function load() {
    setState("loading");
    setError(null);
    try {
      setResult(await fetchLines(form));
      setState("done");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Something went wrong. Please try again.");
      setState("idle");
    }
  }

  const listed = result?.lines.filter((line) => line.kind === "resume") ?? [];
  const unlisted = result?.lines.filter((line) => line.kind === "unlisted") ?? [];

  return (
    <section aria-labelledby="resume-lines" className="space-y-3" data-testid="resume-lines">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 id="resume-lines" className="flex items-center gap-2 text-lg font-semibold">
          <PenLine aria-hidden="true" className="size-4 text-primary" />
          Suggested resume lines
        </h3>
        {state !== "done" && (
          <Button type="button" onClick={load} disabled={state === "loading"} data-print-hide>
            <Sparkles aria-hidden="true" className="size-4" />
            {state === "loading" ? "Writing…" : "Write better lines from my GitHub"}
          </Button>
        )}
      </div>
      <p className="text-sm text-muted-foreground">
        Every line is built only from what your public code shows: its stack, tests, CI and commits. Add results you can prove (users, speed-ups) yourself.
      </p>
      {error && <Alert>{error}</Alert>}

      {result && (
        <div className="space-y-6">
          {result.lines.length === 0 && <p className="text-sm text-muted-foreground">None of the resume&apos;s projects match a public repo yet, so there&apos;s nothing to write from.</p>}
          {(result.source === "rules" || result.replaced > 0) && result.lines.length > 0 && (
            <p className="text-xs text-subtle-foreground" data-testid="lines-note">
              {result.source === "rules"
                ? "AI is unavailable right now, so these lines are written from templates."
                : `${result.replaced === 1 ? "1 AI line" : `${result.replaced} AI lines`} failed the evidence check and ${result.replaced === 1 ? "was" : "were"} replaced with a template.`}
            </p>
          )}
          {listed.length > 0 && (
            <div className="grid items-start gap-4 lg:grid-cols-2">
              {listed.map((item) => (
                <LineCard key={item.repo} item={item} username={username} />
              ))}
            </div>
          )}
          {unlisted.length > 0 && (
            <div className="space-y-3" data-testid="projects-worth-adding">
              <h4 className="font-medium">Projects worth adding</h4>
              <p className="text-sm text-muted-foreground">Strong repos of yours that the resume doesn&apos;t mention.</p>
              <div className="grid items-start gap-4 lg:grid-cols-2">
                {unlisted.map((item) => (
                  <LineCard key={item.repo} item={item} username={username} />
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
