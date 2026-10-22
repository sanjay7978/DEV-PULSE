import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { JobForm } from "@/components/hiring/job-form";
import { getJob } from "@/lib/hiring";
import type { JobStatusId, JobTypeId } from "@/lib/pipeline";
import { requireWorkspacePage } from "@/lib/workspace";
import { hasRole } from "@/lib/workspace-rules";

export const metadata: Metadata = { title: "Edit job" };

export default async function EditJobPage({ params }: { params: Promise<{ slug: string; jobId: string }> }) {
  const { slug, jobId } = await params;
  const { org, role } = await requireWorkspacePage(slug);
  const job = await getJob(org.id, jobId);
  if (!job) notFound();

  return (
    <div className="space-y-6">
      <h2 className="text-lg font-semibold">Edit job</h2>
      <JobForm
        slug={org.slug}
        jobId={job.id}
        canDelete={hasRole(role, "admin")}
        initial={{
          title: job.title,
          type: job.type as JobTypeId,
          status: job.status as JobStatusId,
          location: job.location ?? "",
          description: job.description ?? "",
          rolePreset: job.rolePreset,
        }}
      />
    </div>
  );
}
