"use client";

import { ClipboardList, LoaderCircle, Pencil, RefreshCw, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useRef, useState, useTransition } from "react";
import { PrintButton } from "@/components/report/print-button";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { AnalyzeError, requestAnalysis } from "@/lib/analyze-client";
import { apiErrorSchema, type AnalysisStage } from "@/lib/schemas";
import { type Roadmap, roadmapMarkdown } from "@/lib/skill-roadmap";
import { MilestoneCard } from "./milestone-card";
import { RouteLine } from "./route-line";

const STAGE_LABELS: Record<AnalysisStage, string> = {
  fetching: "Reading GitHub…",
  detecting: "Detecting technologies…",
  scoring: "Scoring…",
  insights: "Writing insights…",
};

const percent = (value: number | null) => (value === null ? "–" : `${value}%`);

function Stat({ label, now, done, testId }: { label: string; now: string; done: string; testId: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4" data-testid={testId}>
      <p className="text-sm font-semibold">{label}</p>
      <p className="mt-2 flex items-baseline gap-2 tabular-nums">
        <span className="font-display text-3xl leading-none">{now}</span>
        <span aria-hidden="true" className="text-subtle-foreground">
          →
        </span>
        <span className="sr-only">now; when done:</span>
        <span className="font-display text-3xl leading-none text-primary">{done}</span>
      </p>
    </div>
  );
}

async function send(url: string, init: RequestInit): Promise<void> {
  const response = await fetch(url, init);
  if (!response.ok) {
    const parsed = apiErrorSchema.safeParse(await response.json().catch(() => null));
    throw new Error(parsed.success ? parsed.data.error.message : "Something went wrong. Please try again.");
  }
}

export function RoadmapView({
  id,
  title: initialTitle,
  username,
  roadmap,
  fromResume,
  analyzedAt,
}: {
  id: string;
  title: string;
  username: string;
  roadmap: Roadmap;
  fromResume: boolean;
  analyzedAt: string;
}) {
  const router = useRouter();
  const [title, setTitle] = useState(initialTitle);
  const [editing, setEditing] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [renameStatus, setRenameStatus] = useState<string | null>(null);
  const [recheckStatus, setRecheckStatus] = useState<string | null>(null);
  const [refreshing, startRefresh] = useTransition();
  const [draft, setDraft] = useState(initialTitle);
  const [stage, setStage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Milestones done before a re-check, to celebrate the ones it turns green.
  const doneBefore = useRef<Set<string> | null>(null);

  useEffect(() => {
    if (!doneBefore.current) return;
    const newlyDone = roadmap.milestones.filter((milestone) => milestone.status === "done" && !doneBefore.current!.has(milestone.id));
    doneBefore.current = null;
    setRecheckStatus(newlyDone.length > 0 ? `Milestone completed: ${newlyDone.map((milestone) => milestone.title).join(", ")}.` : "GitHub checked. No newly completed milestones.");
  }, [roadmap]);

  async function recheck() {
    setError(null);
    setRecheckStatus(null);
    setStage("Reading GitHub…");
    try {
      const result = await requestAnalysis(username, (next) => setStage(STAGE_LABELS[next]), { refresh: true });
      if (result.meta.cached) {
        // The server reuses a report that's only minutes old, so GitHub wasn't read again.
        setRecheckStatus("The recent report was reused. Re-check in a few minutes to read GitHub again.");
        return;
      }
      doneBefore.current = new Set(roadmap.milestones.filter((milestone) => milestone.status === "done").map((milestone) => milestone.id));
      startRefresh(() => router.refresh());
    } catch (caught) {
      setError(caught instanceof AnalyzeError ? caught.message : "Couldn't re-check GitHub. Please try again.");
    } finally {
      setStage(null);
    }
  }

  async function rename(event: FormEvent) {
    event.preventDefault();
    const next = draft.trim();
    if (!next || next === title) {
      setEditing(false);
      return;
    }
    setError(null);
    setRenameStatus(null);
    setRenaming(true);
    try {
      await send(`/api/roadmaps/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: next }) });
      setTitle(next);
      setEditing(false);
      setRenameStatus("Roadmap name saved.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't rename the roadmap. Try Save again.");
    } finally {
      setRenaming(false);
    }
  }

  async function remove() {
    if (!window.confirm(`Delete “${title}”?`)) return;
    try {
      await send(`/api/roadmaps/${id}`, { method: "DELETE" });
      toast("Roadmap deleted");
      router.push("/roadmap");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't delete the roadmap.");
    }
  }

  async function copy() {
    await navigator.clipboard.writeText(roadmapMarkdown(title, username, roadmap)).catch(() => undefined);
    toast("Roadmap copied as Markdown");
  }

  const { milestones } = roadmap;
  const analyzed = new Date(analyzedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

  return (
    <div className="space-y-8">
      <header>
        <p className="text-sm font-semibold">Skill-gap roadmap · @{username}</p>
        {editing ? (
          <form onSubmit={rename} className="mt-2 flex max-w-2xl flex-wrap gap-2" data-print-hide>
            <label htmlFor="roadmap-title" className="sr-only">
              Roadmap name
            </label>
            <Input id="roadmap-title" value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={100} disabled={renaming} autoFocus className="min-w-[14rem] flex-1" />
            <Button type="submit" disabled={renaming}>{renaming ? "Saving…" : "Save"}</Button>
            <Button type="button" variant="outline" disabled={renaming} onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </form>
        ) : (
          <h1 className="mt-2 flex flex-wrap items-center gap-3 font-display text-4xl tracking-tight sm:text-5xl">
            <span data-testid="roadmap-title">{title}</span>
            <button
              type="button"
              onClick={() => {
                setDraft(title);
                setRenameStatus(null);
                setEditing(true);
              }}
              className="inline-grid size-8 place-items-center rounded-md text-subtle-foreground hover:bg-muted hover:text-foreground"
              aria-label="Rename roadmap"
              data-print-hide
            >
              <Pencil aria-hidden="true" className="size-4" />
            </button>
          </h1>
        )}
        {renameStatus && <p role="status" className="mt-2 text-sm text-muted-foreground">{renameStatus}</p>}
        <p className="mt-3 max-w-2xl text-muted-foreground">
          {roadmap.completed} of {milestones.length} milestones done. Each one turns green on its own when GitHub shows the code: there&apos;s nothing to tick off by hand.
        </p>
      </header>

      <div className={fromResume && roadmap.now.backed !== null ? "grid gap-3 sm:grid-cols-3" : "grid gap-3 sm:grid-cols-2"}>
        <Stat label="GitHub fit" now={percent(roadmap.now.fit)} done={percent(roadmap.done.fit)} testId="stat-fit" />
        <Stat
          label="Required skills in code"
          now={`${roadmap.now.required.demonstrated}/${roadmap.now.required.assessable}`}
          done={`${roadmap.done.required.demonstrated}/${roadmap.done.required.assessable}`}
          testId="stat-required"
        />
        {fromResume && roadmap.now.backed !== null && <Stat label="Evidence-backed fit" now={percent(roadmap.now.backed)} done={percent(roadmap.done.backed)} testId="stat-backed" />}
      </div>

      <div className="space-y-2">
        <RouteLine roadmap={roadmap} />
        <p className="text-xs text-subtle-foreground">Projected fit simulates the job requirements DevPulse can check in public code.</p>
      </div>

      <div className="flex flex-wrap items-center gap-2" data-print-hide>
        <Button type="button" onClick={recheck} disabled={stage !== null || refreshing}>
          {stage || refreshing ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : <RefreshCw aria-hidden="true" className="size-4" />}
          {stage ?? (refreshing ? "Updating roadmap…" : "Re-check my GitHub")}
        </Button>
        <Button type="button" variant="outline" onClick={copy}>
          <ClipboardList aria-hidden="true" className="size-4" />
          Copy as Markdown
        </Button>
        <PrintButton fileName={`${title} roadmap`} />
        <Button type="button" variant="outline" onClick={remove} className="ml-auto">
          <Trash2 aria-hidden="true" className="size-4" />
          Delete
        </Button>
      </div>
      <p className="text-xs text-subtle-foreground" aria-live="polite">
        Progress as of the analysis on {analyzed}. {recheckStatus ?? "Push your work, then re-check."}
      </p>
      {error && <Alert>{error}</Alert>}

      <div className="space-y-4">
        {milestones.map((milestone, index) => (
          <MilestoneCard key={milestone.id} milestone={milestone} index={index} username={username} />
        ))}
      </div>

      <p className="text-xs text-subtle-foreground">
        Milestones come from DevPulse&apos;s own detection rules, the same ones behind the score, with no AI. Technologies count only in repos DevPulse counts at half or more, so not in tutorials or bulk uploads. The projected fit re-runs the job match as if each
        milestone were done. Only the job&apos;s requirement names are saved, never the job description or your resume.
      </p>
    </div>
  );
}
