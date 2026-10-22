"use client";

import { BriefcaseBusiness } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { errorMessage, hireRequest } from "@/lib/hire-client";
import { importResponseSchema } from "@/lib/hire-schemas";

export interface ImportTarget {
  jobId: string;
  title: string;
  workspaceSlug: string;
  workspaceName: string;
}

/** Sends the analyzed shortlist into a job's pipeline (Applied column), reusing candidates the workspace already has. */
export function AddToJob({ targets, usernames }: { targets: ImportTarget[]; usernames: string[] }) {
  const [jobId, setJobId] = useState(targets[0]?.jobId ?? "");
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string; href?: string } | null>(null);
  const target = targets.find((item) => item.jobId === jobId);
  const multipleWorkspaces = new Set(targets.map((item) => item.workspaceSlug)).size > 1;

  async function add() {
    if (!target) return;
    setPending(true);
    setResult(null);
    try {
      const { added, alreadyInJob } = await hireRequest(`/api/workspaces/${target.workspaceSlug}/jobs/${target.jobId}/import`, {
        method: "POST",
        body: { usernames },
        schema: importResponseSchema,
      });
      setResult({
        ok: true,
        text: `Added ${added} to ${target.title}${alreadyInJob > 0 ? ` (${alreadyInJob} already there)` : ""}.`,
        href: `/w/${target.workspaceSlug}/jobs/${target.jobId}`,
      });
    } catch (caught) {
      setResult({ ok: false, text: errorMessage(caught) });
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border px-4 py-3 text-sm">
      <BriefcaseBusiness aria-hidden="true" className="size-4 text-primary" />
      <label htmlFor="shortlist-job-target">Add the {usernames.length} analyzed to</label>
      <select
        id="shortlist-job-target"
        className="h-9 max-w-xs rounded-md border border-input bg-card px-2 text-sm outline-none focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-ring"
        value={jobId}
        onChange={(event) => setJobId(event.target.value)}
        disabled={pending}
      >
        {targets.map((item) => (
          <option key={item.jobId} value={item.jobId}>
            {multipleWorkspaces ? `${item.workspaceName}: ${item.title}` : item.title}
          </option>
        ))}
      </select>
      <Button type="button" size="sm" variant="outline" onClick={add} disabled={pending || !target || usernames.length === 0}>
        {pending ? "Adding…" : "Add to job"}
      </Button>
      {result && (
        <p role="status" className={result.ok ? "w-full text-primary" : "w-full text-danger"}>
          {result.text}{" "}
          {result.href && (
            <Link href={result.href} className="font-medium underline underline-offset-2">
              Open the board
            </Link>
          )}
        </p>
      )}
    </div>
  );
}
