"use client";

import { ChevronDown, UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CandidateFields, type CandidateFormValues, EMPTY_CANDIDATE } from "@/components/hiring/candidate-fields";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { errorMessage, hireRequest } from "@/lib/hire-client";
import { candidateResponseSchema } from "@/lib/hire-schemas";
import { cn } from "@/lib/utils";

/** Collapsible "Add candidate" panel; with a jobId the candidate goes straight into that job's Applied column. */
export function AddCandidateForm({ slug, jobId, defaultOpen = false }: { slug: string; jobId?: string; defaultOpen?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(defaultOpen);
  const [values, setValues] = useState<CandidateFormValues>(EMPTY_CANDIDATE);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    setNotice(null);
    try {
      const result = await hireRequest(`/api/workspaces/${slug}/candidates`, { method: "POST", body: { ...values, ...(jobId ? { jobId } : {}) }, schema: candidateResponseSchema });
      setNotice(
        result.existing
          ? jobId
            ? `${values.githubUsername} was already in this workspace, so their existing profile was added to this job.`
            : `${values.githubUsername} is already in this workspace.`
          : `Added ${values.name.trim()}.`,
      );
      setValues(EMPTY_CANDIDATE);
      router.refresh();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="rounded-lg border border-border bg-card">
      <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-medium">
        <span className="inline-flex items-center gap-2">
          <UserPlus aria-hidden="true" className="size-4 text-primary" />
          Add a candidate
        </span>
        <ChevronDown aria-hidden="true" className={cn("size-4 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <form onSubmit={onSubmit} className="space-y-4 border-t border-border p-4">
          <CandidateFields idPrefix={jobId ? "add-to-job" : "add-candidate"} values={values} onChange={setValues} disabled={pending} />
          <p className="text-xs text-muted-foreground">With a GitHub username, the card shows their score and job fit once their profile is analyzed.</p>
          {error && <Alert>{error}</Alert>}
          {notice && (
            <Alert variant="info" role="status">
              {notice}
            </Alert>
          )}
          <Button type="submit" disabled={pending || values.name.trim().length === 0}>
            {pending ? "Adding…" : "Add candidate"}
          </Button>
        </form>
      )}
    </div>
  );
}
