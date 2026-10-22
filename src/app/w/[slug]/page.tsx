import { BriefcaseBusiness, MapPin, Plus, UserPlus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ActivityFeed } from "@/components/hiring/activity-feed";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { listJobs, recentActivity } from "@/lib/hiring";
import { ACTIVE_STAGES, JOB_STATUS_LABELS, JOB_TYPE_LABELS, type JobStatusId, type JobTypeId, STAGE_LABELS } from "@/lib/pipeline";
import { prisma } from "@/lib/prisma";
import { requireWorkspacePage } from "@/lib/workspace";
import { hasRole } from "@/lib/workspace-rules";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { org } = await requireWorkspacePage((await params).slug);
  return { title: org.name };
}

export default async function WorkspaceJobsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { org, role } = await requireWorkspacePage((await params).slug);
  const [jobs, activity, memberCount] = await Promise.all([listJobs(org.id), recentActivity(org.id, {}, 15), prisma.membership.count({ where: { organizationId: org.id } })]);

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_18rem]">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Jobs</h2>
          <Button asChild size="sm">
            <Link href={`/w/${org.slug}/jobs/new`}>
              <Plus aria-hidden="true" className="size-4" />
              New job
            </Link>
          </Button>
        </div>

        {jobs.length === 0 ? (
          <Card className="p-6">
            <BriefcaseBusiness aria-hidden="true" className="size-6 text-primary" />
            <h3 className="mt-3 font-medium">Create your first job or campus drive</h3>
            <p className="mt-1 max-w-lg text-sm text-muted-foreground">
              Each job gets a pipeline board. Paste its description and every candidate is matched against it, using the evidence in their code.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button asChild size="sm">
                <Link href={`/w/${org.slug}/jobs/new`}>New job</Link>
              </Button>
              {hasRole(role, "admin") && memberCount === 1 && (
                <Button asChild variant="outline" size="sm">
                  <Link href={`/w/${org.slug}/settings`}>
                    <UserPlus aria-hidden="true" className="size-4" />
                    Invite your team
                  </Link>
                </Button>
              )}
            </div>
          </Card>
        ) : (
          <ul className="space-y-3" aria-label="Jobs">
            {jobs.map((job) => (
              <li key={job.id}>
                <Link href={`/w/${org.slug}/jobs/${job.id}`} className="group block rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                  <Card className="p-4 transition-colors group-hover:border-border-strong sm:p-5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-medium">{job.title}</h3>
                      <Badge variant="outline">{JOB_TYPE_LABELS[job.type as JobTypeId]}</Badge>
                      {job.status !== "open" && <Badge variant={job.status === "draft" ? "warning" : "default"}>{JOB_STATUS_LABELS[job.status as JobStatusId]}</Badge>}
                    </div>
                    {job.location && (
                      <p className="mt-1 inline-flex items-center gap-1 text-xs text-muted-foreground">
                        <MapPin aria-hidden="true" className="size-3" />
                        {job.location}
                      </p>
                    )}
                    <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      <span className="font-medium text-foreground">
                        {job.counts.total} {job.counts.total === 1 ? "candidate" : "candidates"}
                      </span>
                      {ACTIVE_STAGES.filter((stage) => job.counts.byStage[stage] > 0).map((stage) => (
                        <span key={stage}>
                          {STAGE_LABELS[stage]} {job.counts.byStage[stage]}
                        </span>
                      ))}
                      {job.counts.byStage.hired > 0 && <span className="text-primary">Hired {job.counts.byStage.hired}</span>}
                    </p>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>

      <aside className="space-y-3">
        <h2 className="text-lg font-semibold">Recent activity</h2>
        <ActivityFeed slug={org.slug} items={activity} />
      </aside>
    </div>
  );
}
