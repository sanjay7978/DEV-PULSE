"use client";

import { Mail, Pencil } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CandidateFields, type CandidateFormValues } from "@/components/hiring/candidate-fields";
import { selectClass, textareaClass } from "@/components/hiring/form-styles";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PLATFORM_LABELS, profileUrl } from "@/lib/coding-handles";
import { errorMessage, hireRequest } from "@/lib/hire-client";
import { NOTE_MAX } from "@/lib/hire-schemas";
import { STAGE_LABELS, STAGES, type Stage } from "@/lib/pipeline";

export interface ProfileCandidate {
  id: string;
  name: string;
  email: string | null;
  college: string | null;
  graduationYear: number | null;
  githubUsername: string | null;
  leetcodeUsername: string | null;
  codeforcesHandle: string | null;
}

export interface ProfileApplication {
  id: string;
  stage: Stage;
  rejectionReason: string | null;
  job: { id: string; title: string; closed: boolean };
}

export interface ProfileNote {
  id: string;
  body: string;
  author: string | null;
  createdAt: string;
  canDelete: boolean;
}

interface Props {
  slug: string;
  candidate: ProfileCandidate;
  applications: ProfileApplication[];
  availableJobs: Array<{ id: string; title: string }>;
  notes: ProfileNote[];
  canDelete: boolean;
}

function toForm(candidate: ProfileCandidate): CandidateFormValues {
  return {
    name: candidate.name,
    githubUsername: candidate.githubUsername ?? "",
    email: candidate.email ?? "",
    college: candidate.college ?? "",
    graduationYear: candidate.graduationYear ? String(candidate.graduationYear) : "",
    leetcodeUsername: candidate.leetcodeUsername ?? "",
    codeforcesHandle: candidate.codeforcesHandle ?? "",
  };
}

export function CandidateProfile({ slug, candidate, applications, availableJobs, notes, canDelete }: Props) {
  return (
    <div className="space-y-6">
      <DetailsCard slug={slug} candidate={candidate} canDelete={canDelete} />
      <JobsCard slug={slug} candidateId={candidate.id} applications={applications} availableJobs={availableJobs} />
      <NotesCard slug={slug} candidateId={candidate.id} notes={notes} />
    </div>
  );
}

function DetailsCard({ slug, candidate, canDelete }: { slug: string; candidate: ProfileCandidate; canDelete: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [values, setValues] = useState(() => toForm(candidate));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      await hireRequest(`/api/workspaces/${slug}/candidates/${candidate.id}`, { method: "PATCH", body: values });
      setEditing(false);
      router.refresh();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setPending(false);
    }
  }

  async function remove() {
    if (!window.confirm(`Permanently delete ${candidate.name}, with their notes and history in every job? This can't be undone.`)) return;
    setPending(true);
    try {
      await hireRequest(`/api/workspaces/${slug}/candidates/${candidate.id}`, { method: "DELETE" });
      router.push(`/w/${slug}/candidates`);
      router.refresh();
    } catch (caught) {
      setError(errorMessage(caught));
      setPending(false);
    }
  }

  return (
    <Card className="p-5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-base font-semibold">Details</h3>
        {!editing && (
          <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
            <Pencil aria-hidden="true" className="size-3.5" />
            Edit
          </Button>
        )}
      </div>
      {editing ? (
        <form onSubmit={save} className="mt-4 space-y-4">
          <CandidateFields idPrefix="edit-candidate" values={values} onChange={setValues} disabled={pending} />
          {error && <Alert>{error}</Alert>}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={pending || values.name.trim() === ""}>
              {pending ? "Saving…" : "Save"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setEditing(false);
                setValues(toForm(candidate));
                setError(null);
              }}
            >
              Cancel
            </Button>
            {canDelete && (
              <Button type="button" variant="outline" className="ml-auto border-danger/40 text-danger hover:bg-danger-soft" onClick={remove} disabled={pending}>
                Delete candidate
              </Button>
            )}
          </div>
        </form>
      ) : (
        <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs text-muted-foreground">Email</dt>
            <dd>
              {candidate.email ? (
                <a href={`mailto:${candidate.email}`} className="inline-flex items-center gap-1 underline-offset-2 hover:underline">
                  <Mail aria-hidden="true" className="size-3.5" />
                  {candidate.email}
                </a>
              ) : (
                <span className="text-subtle-foreground">Not added</span>
              )}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">GitHub</dt>
            <dd>
              {candidate.githubUsername ? (
                <a href={`https://github.com/${candidate.githubUsername}`} className="underline-offset-2 hover:underline" rel="noreferrer" target="_blank">
                  @{candidate.githubUsername}
                </a>
              ) : (
                <span className="text-subtle-foreground">Not added</span>
              )}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">College</dt>
            <dd>{candidate.college ?? <span className="text-subtle-foreground">Not added</span>}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Graduation year</dt>
            <dd>{candidate.graduationYear ?? <span className="text-subtle-foreground">Not added</span>}</dd>
          </div>
          {(["leetcode", "codeforces"] as const).map((platform) => {
            const handle = platform === "leetcode" ? candidate.leetcodeUsername : candidate.codeforcesHandle;
            return (
              <div key={platform}>
                <dt className="text-xs text-muted-foreground">{PLATFORM_LABELS[platform]}</dt>
                <dd>
                  {handle ? (
                    <a href={profileUrl(platform, handle)} className="underline-offset-2 hover:underline" rel="noreferrer" target="_blank">
                      {handle}
                    </a>
                  ) : (
                    <span className="text-subtle-foreground">Not added</span>
                  )}
                </dd>
              </div>
            );
          })}
        </dl>
      )}
    </Card>
  );
}

function JobsCard({ slug, candidateId, applications, availableJobs }: { slug: string; candidateId: string; applications: ProfileApplication[]; availableJobs: Array<{ id: string; title: string }> }) {
  const router = useRouter();
  const [jobId, setJobId] = useState(availableJobs[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Shown immediately while a stage change saves; cleared when fresh data arrives.
  const [pendingStages, setPendingStages] = useState<Record<string, Stage>>({});

  async function run(action: () => Promise<unknown>, onError?: () => void) {
    setBusy(true);
    setError(null);
    try {
      await action();
      router.refresh();
    } catch (caught) {
      onError?.();
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  function moveTo(application: ProfileApplication, stage: Stage) {
    let rejectionReason: string | undefined;
    if (stage === "rejected") {
      const answer = window.prompt("Reason for rejecting (optional, visible to your team):", "");
      if (answer === null) return;
      rejectionReason = answer;
    }
    setPendingStages((current) => ({ ...current, [application.id]: stage }));
    void run(
      () => hireRequest(`/api/workspaces/${slug}/applications/${application.id}`, { method: "PATCH", body: { stage, ...(rejectionReason !== undefined ? { rejectionReason } : {}) } }),
      () =>
        setPendingStages((current) => Object.fromEntries(Object.entries(current).filter(([id]) => id !== application.id))),
    );
  }

  return (
    <Card className="p-5">
      <h3 className="text-base font-semibold">Jobs</h3>
      {error && <Alert className="mt-3">{error}</Alert>}
      {applications.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">Not in any job yet.</p>
      ) : (
        <ul className="mt-3 divide-y divide-border" aria-label="Jobs">
          {applications.map((application) => (
            <li key={application.id} className="flex flex-wrap items-center gap-3 py-3" data-testid="candidate-application">
              <div className="min-w-0 flex-1">
                <Link href={`/w/${slug}/jobs/${application.job.id}`} className="text-sm font-medium hover:underline">
                  {application.job.title}
                </Link>
                {application.job.closed && <span className="ml-2 text-xs text-muted-foreground">(closed)</span>}
                {application.stage === "rejected" && application.rejectionReason && <p className="text-xs text-muted-foreground">Reason: {application.rejectionReason}</p>}
              </div>
              <label htmlFor={`stage-${application.id}`} className="sr-only">
                Stage in {application.job.title}
              </label>
              <select id={`stage-${application.id}`} className={`${selectClass} h-9 w-auto`} value={pendingStages[application.id] ?? application.stage} disabled={busy} onChange={(event) => moveTo(application, event.target.value as Stage)}>
                {STAGES.map((stage) => (
                  <option key={stage} value={stage}>
                    {STAGE_LABELS[stage]}
                  </option>
                ))}
              </select>
              <Button
                variant="ghost"
                size="sm"
                disabled={busy}
                onClick={() => {
                  if (window.confirm(`Remove from ${application.job.title}? Their notes stay.`)) void run(() => hireRequest(`/api/workspaces/${slug}/applications/${application.id}`, { method: "DELETE" }));
                }}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
      {availableJobs.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <label htmlFor="add-to-job" className="text-sm">
            Add to
          </label>
          <select id="add-to-job" className={`${selectClass} h-9 w-auto max-w-xs`} value={jobId} onChange={(event) => setJobId(event.target.value)} disabled={busy}>
            {availableJobs.map((job) => (
              <option key={job.id} value={job.id}>
                {job.title}
              </option>
            ))}
          </select>
          <Button size="sm" variant="outline" disabled={busy || !jobId} onClick={() => void run(() => hireRequest(`/api/workspaces/${slug}/jobs/${jobId}/applications`, { method: "POST", body: { candidateId } }))}>
            Add
          </Button>
        </div>
      )}
    </Card>
  );
}

function NotesCard({ slug, candidateId, notes }: { slug: string; candidateId: string; notes: ProfileNote[] }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<unknown>, after?: () => void) {
    setBusy(true);
    setError(null);
    try {
      await action();
      after?.();
      router.refresh();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="p-5">
      <h3 className="text-base font-semibold">Notes</h3>
      <p className="mt-1 text-xs text-muted-foreground">Visible to everyone in this workspace.</p>
      <form
        className="mt-3 space-y-2"
        onSubmit={(event) => {
          event.preventDefault();
          void run(() => hireRequest(`/api/workspaces/${slug}/candidates/${candidateId}/notes`, { method: "POST", body: { body } }), () => setBody(""));
        }}
      >
        <label htmlFor="note-body" className="sr-only">
          New note
        </label>
        <textarea id="note-body" className={textareaClass} rows={3} value={body} onChange={(event) => setBody(event.target.value)} maxLength={NOTE_MAX} placeholder="Phone screen went well; strong on graphs, ask about system design next." disabled={busy} />
        <Button type="submit" size="sm" disabled={busy || body.trim() === ""}>
          Add note
        </Button>
      </form>
      {error && <Alert className="mt-3">{error}</Alert>}
      {notes.length > 0 && (
        <ul className="mt-4 space-y-3" aria-label="Notes">
          {notes.map((note) => (
            <li key={note.id} className="rounded-lg border border-border p-3" data-testid="note">
              <p className="whitespace-pre-wrap break-words text-sm">{note.body}</p>
              <div className="mt-2 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>
                  {note.author ?? "Former member"} · {new Date(note.createdAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}
                </span>
                {note.canDelete && (
                  <button type="button" className="underline-offset-2 hover:text-foreground hover:underline" disabled={busy} onClick={() => void run(() => hireRequest(`/api/workspaces/${slug}/notes/${note.id}`, { method: "DELETE" }))}>
                    Delete
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
