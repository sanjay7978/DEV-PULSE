"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { labelClass, selectClass, textareaClass } from "@/components/hiring/form-styles";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ROLE_IDS, ROLE_PRESETS, type RoleId } from "@/engine/roles";
import { errorMessage, hireRequest } from "@/lib/hire-client";
import { JOB_TITLE_MAX, jobResponseSchema } from "@/lib/hire-schemas";
import { JOB_STATUS_LABELS, JOB_STATUSES, JOB_TYPE_LABELS, JOB_TYPES, type JobStatusId, type JobTypeId } from "@/lib/pipeline";
import { JOB_DESCRIPTION_MAX, JOB_DESCRIPTION_MIN } from "@/lib/schemas";

export interface JobFormValues {
  title: string;
  type: JobTypeId;
  status: JobStatusId;
  location: string;
  description: string;
  rolePreset: RoleId;
}

const EMPTY: JobFormValues = { title: "", type: "internship", status: "open", location: "", description: "", rolePreset: "general" };

export function JobForm({ slug, jobId, initial = EMPTY, canDelete = false }: { slug: string; jobId?: string; initial?: JobFormValues; canDelete?: boolean }) {
  const router = useRouter();
  const [values, setValues] = useState<JobFormValues>(initial);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; jobId: string } | null>(null);
  const set = <K extends keyof JobFormValues>(key: K, value: JobFormValues[K]) => setValues((current) => ({ ...current, [key]: value }));

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const job = await hireRequest(jobId ? `/api/workspaces/${slug}/jobs/${jobId}` : `/api/workspaces/${slug}/jobs`, {
        method: jobId ? "PATCH" : "POST",
        body: values,
        schema: jobResponseSchema,
      });
      if (job.requirementsNote) {
        setNotice({ text: job.requirementsNote, jobId: job.id });
        setPending(false);
        return;
      }
      router.push(`/w/${slug}/jobs/${job.id}`);
      router.refresh();
    } catch (caught) {
      setError(errorMessage(caught));
      setPending(false);
    }
  }

  async function onDelete() {
    if (!jobId || !window.confirm("Delete this job and its whole pipeline? Candidates stay in the workspace.")) return;
    setPending(true);
    try {
      await hireRequest(`/api/workspaces/${slug}/jobs/${jobId}`, { method: "DELETE" });
      router.push(`/w/${slug}`);
      router.refresh();
    } catch (caught) {
      setError(errorMessage(caught));
      setPending(false);
    }
  }

  const descriptionLength = values.description.trim().length;

  return (
    <form onSubmit={onSubmit} className="max-w-3xl space-y-5">
      <div>
        <label htmlFor="job-title" className={labelClass}>
          Title
        </label>
        <Input id="job-title" className="mt-2" value={values.title} onChange={(event) => set("title", event.target.value)} maxLength={JOB_TITLE_MAX} required placeholder="Software Engineer Intern, Summer 2027" />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label htmlFor="job-type" className={labelClass}>
            Type
          </label>
          <select id="job-type" className={`mt-2 ${selectClass}`} value={values.type} onChange={(event) => set("type", event.target.value as JobTypeId)}>
            {JOB_TYPES.map((type) => (
              <option key={type} value={type}>
                {JOB_TYPE_LABELS[type]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="job-status" className={labelClass}>
            Status
          </label>
          <select id="job-status" className={`mt-2 ${selectClass}`} value={values.status} onChange={(event) => set("status", event.target.value as JobStatusId)}>
            {JOB_STATUSES.map((status) => (
              <option key={status} value={status}>
                {JOB_STATUS_LABELS[status]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="job-location" className={labelClass}>
            Location <span className="font-normal text-muted-foreground">(optional)</span>
          </label>
          <Input id="job-location" className="mt-2 h-10" value={values.location} onChange={(event) => set("location", event.target.value)} maxLength={120} placeholder="Bengaluru · Remote" />
        </div>
      </div>

      <div>
        <label htmlFor="job-role" className={labelClass}>
          Score weighting
        </label>
        <select id="job-role" className={`mt-2 ${selectClass} sm:max-w-xs`} value={values.rolePreset} onChange={(event) => set("rolePreset", event.target.value as RoleId)}>
          {ROLE_IDS.map((role) => (
            <option key={role} value={role}>
              {ROLE_PRESETS[role].label}
            </option>
          ))}
        </select>
        <p className="mt-1.5 text-xs text-muted-foreground">{ROLE_PRESETS[values.rolePreset].description}</p>
      </div>

      <div>
        <label htmlFor="job-description" className={labelClass}>
          Job description <span className="font-normal text-muted-foreground">(optional, recommended)</span>
        </label>
        <textarea
          id="job-description"
          className={`mt-2 ${textareaClass}`}
          rows={10}
          value={values.description}
          onChange={(event) => set("description", event.target.value)}
          maxLength={JOB_DESCRIPTION_MAX}
          placeholder="Paste the posting. DevPulse reads its requirements once and matches every candidate's evidence against them."
        />
        <p className="mt-1.5 text-xs text-muted-foreground">
          {descriptionLength > 0 && descriptionLength < JOB_DESCRIPTION_MIN
            ? `${JOB_DESCRIPTION_MIN - descriptionLength} more characters needed to match candidates against it.`
            : "Requirements are extracted once when you save (at most one AI request, none if this text was seen before)."}
        </p>
      </div>

      {error && <Alert>{error}</Alert>}
      {notice && (
        <Alert variant="warning" role="status">
          <span>
            {notice.text}{" "}
            <Link href={`/w/${slug}/jobs/${notice.jobId}`} className="font-medium underline underline-offset-2">
              Open the job
            </Link>
          </span>
        </Alert>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending || values.title.trim().length < 2}>
          {pending ? "Saving…" : jobId ? "Save changes" : "Create job"}
        </Button>
        <Button asChild variant="ghost">
          <Link href={jobId ? `/w/${slug}/jobs/${jobId}` : `/w/${slug}`}>Cancel</Link>
        </Button>
        {canDelete && jobId && (
          <Button type="button" variant="outline" className="ml-auto border-danger/40 text-danger hover:bg-danger-soft" onClick={onDelete} disabled={pending}>
            Delete job
          </Button>
        )}
      </div>
    </form>
  );
}
