import { ArrowLeft, MapPin, Pencil } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActivityFeed } from "@/components/hiring/activity-feed";
import { AddCandidateForm } from "@/components/hiring/add-candidate-form";
import { PipelineBoard } from "@/components/hiring/pipeline-board";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ROLE_PRESETS } from "@/engine/roles";
import { getBoardCards, getJob, recentActivity } from "@/lib/hiring";
import { dedupeRequirements } from "@/lib/job-match";
import { JOB_STATUS_LABELS, JOB_TYPE_LABELS, type JobStatusId, type JobTypeId } from "@/lib/pipeline";
import { requireWorkspacePage } from "@/lib/workspace";

type Params = { params: Promise<{ slug: string; jobId: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug, jobId } = await params;
  const { org } = await requireWorkspacePage(slug);
  const job = await getJob(org.id, jobId);
  return { title: job?.title ?? "Job" };
}

export default async function JobPage({ params }: Params) {
  const { slug, jobId } = await params;
  const { org } = await requireWorkspacePage(slug);
  const job = await getJob(org.id, jobId);
  if (!job) notFound();
  const [cards, activity] = await Promise.all([getBoardCards(org.id, job), recentActivity(org.id, { jobId: job.id }, 10)]);
  const requirements = job.requirements ? dedupeRequirements(job.requirements) : null;

  return (
    <div className="space-y-6">
      <div>
        <Link href={`/w/${org.slug}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft aria-hidden="true" className="size-4" />
          All jobs
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <h2 className="text-2xl font-semibold tracking-tight">{job.title}</h2>
          <Badge variant="outline">{JOB_TYPE_LABELS[job.type as JobTypeId]}</Badge>
          <Badge variant={job.status === "open" ? "accent" : job.status === "draft" ? "warning" : "default"}>{JOB_STATUS_LABELS[job.status as JobStatusId]}</Badge>
          <Button asChild variant="ghost" size="sm" className="ml-auto">
            <Link href={`/w/${org.slug}/jobs/${job.id}/edit`}>
              <Pencil aria-hidden="true" className="size-3.5" />
              Edit job
            </Link>
          </Button>
        </div>
        <p className="mt-1 flex flex-wrap gap-x-4 text-sm text-muted-foreground">
          {job.location && (
            <span className="inline-flex items-center gap-1">
              <MapPin aria-hidden="true" className="size-3.5" />
              {job.location}
            </span>
          )}
          <span>Scores weighted for {ROLE_PRESETS[job.rolePreset].label}</span>
        </p>
      </div>

      {requirements && requirements.length > 0 ? (
        <div data-testid="job-requirements">
          <p className="text-xs text-muted-foreground">
            Matching candidates against {requirements.length} requirements
            {job.requirementsSource === "rules" ? " (read by keyword rules, no AI)" : ""}:
          </p>
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {requirements.slice(0, 16).map((requirement) => (
              <li key={`${requirement.importance}-${requirement.name}`}>
                <Badge variant={requirement.importance === "required" ? "accent" : "outline"}>{requirement.name}</Badge>
              </li>
            ))}
            {requirements.length > 16 && <li className="text-xs text-muted-foreground">+{requirements.length - 16} more</li>}
          </ul>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          No job description yet, so cards show scores but no job fit.{" "}
          <Link href={`/w/${org.slug}/jobs/${job.id}/edit`} className="underline underline-offset-2 hover:text-foreground">
            Add one
          </Link>
          .
        </p>
      )}

      <AddCandidateForm slug={org.slug} jobId={job.id} defaultOpen={cards.length === 0} />

      <PipelineBoard
        slug={org.slug}
        cards={cards}
        hasRequirements={Boolean(requirements && requirements.length > 0)}
        roleLabel={job.rolePreset === "general" ? null : ROLE_PRESETS[job.rolePreset].label}
      />

      <section className="max-w-2xl space-y-3">
        <h2 className="text-lg font-semibold">Activity in this job</h2>
        <ActivityFeed slug={org.slug} items={activity} emptyText="No activity yet." />
      </section>
    </div>
  );
}
