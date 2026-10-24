import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActivityFeed } from "@/components/hiring/activity-feed";
import { AnalyzeGithubButton } from "@/components/hiring/analyze-github-button";
import { CandidateProfile, type ProfileApplication, type ProfileNote } from "@/components/hiring/candidate-profile";
import { CodingProfiles } from "@/components/hiring/coding-profiles";
import { Report } from "@/components/report/report";
import { Card } from "@/components/ui/card";
import { isRoleId } from "@/engine/roles";
import { getStoredReport } from "@/lib/analysis-cache";
import { getCodingProfile } from "@/lib/coding-profile-cache";
import { getCandidate, recentActivity } from "@/lib/hiring";
import type { Stage } from "@/lib/pipeline";
import { prisma } from "@/lib/prisma";
import { requireWorkspacePage } from "@/lib/workspace";
import { hasRole } from "@/lib/workspace-rules";

type Params = { params: Promise<{ slug: string; candidateId: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug, candidateId } = await params;
  const { org } = await requireWorkspacePage(slug);
  const candidate = await getCandidate(org.id, candidateId);
  return { title: candidate?.name ?? "Candidate" };
}

export default async function CandidatePage({ params }: Params) {
  const { slug, candidateId } = await params;
  const { org, role, user } = await requireWorkspacePage(slug);
  const candidate = await getCandidate(org.id, candidateId);
  if (!candidate) notFound();

  const [report, activity, openJobs, leetcodeFacts, codeforcesFacts] = await Promise.all([
    candidate.githubUsername ? getStoredReport(candidate.githubUsername) : Promise.resolve(null),
    recentActivity(org.id, { candidateId: candidate.id }, 20),
    prisma.job.findMany({ where: { organizationId: org.id, status: { not: "closed" } }, orderBy: { createdAt: "desc" }, select: { id: true, title: true } }),
    candidate.leetcodeUsername ? getCodingProfile("leetcode", candidate.leetcodeUsername) : Promise.resolve(null),
    candidate.codeforcesHandle ? getCodingProfile("codeforces", candidate.codeforcesHandle) : Promise.resolve(null),
  ]);
  const inJobs = new Set(candidate.applications.map((application) => application.job.id));
  const applications: ProfileApplication[] = candidate.applications.map((application) => ({
    id: application.id,
    stage: application.stage as Stage,
    rejectionReason: application.rejectionReason,
    job: { id: application.job.id, title: application.job.title, closed: application.job.status === "closed" },
  }));
  const notes: ProfileNote[] = candidate.notes.map((note) => ({
    id: note.id,
    body: note.body,
    author: note.author?.name ?? null,
    createdAt: note.createdAt.toISOString(),
    canDelete: note.authorId === user.userId || hasRole(role, "admin"),
  }));
  // Show the report weighted the way the candidate's first job is.
  const firstRole = candidate.applications.map((application) => application.job.rolePreset).find(isRoleId) ?? "general";

  return (
    <div className="space-y-8">
      <div>
        <Link href={`/w/${org.slug}/candidates`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft aria-hidden="true" className="size-4" />
          All candidates
        </Link>
        <h2 className="mt-2 text-2xl font-semibold tracking-tight">{candidate.name}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Added {candidate.createdAt.toLocaleDateString("en-US", { dateStyle: "medium" })}
          {candidate.addedBy ? ` by ${candidate.addedBy.name}` : ""}
          {candidate.source === "shortlist" ? " from a shortlist" : ""}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <CandidateProfile
          slug={org.slug}
          candidate={{
            id: candidate.id,
            name: candidate.name,
            email: candidate.email,
            college: candidate.college,
            graduationYear: candidate.graduationYear,
            githubUsername: candidate.githubUsername,
            leetcodeUsername: candidate.leetcodeUsername,
            codeforcesHandle: candidate.codeforcesHandle,
          }}
          applications={applications}
          availableJobs={openJobs.filter((job) => !inJobs.has(job.id))}
          notes={notes}
          canDelete={hasRole(role, "admin")}
        />
        <aside className="space-y-3">
          <h3 className="text-base font-semibold">Activity</h3>
          <ActivityFeed slug={org.slug} items={activity} />
        </aside>
      </div>

      <section aria-labelledby="problem-solving" className="space-y-4">
        <h2 id="problem-solving" className="text-lg font-semibold">
          Problem solving
        </h2>
        <CodingProfiles
          leetcode={candidate.leetcodeUsername ? { handle: candidate.leetcodeUsername, facts: leetcodeFacts?.platform === "leetcode" ? leetcodeFacts : null } : null}
          codeforces={candidate.codeforcesHandle ? { handle: candidate.codeforcesHandle, facts: codeforcesFacts?.platform === "codeforces" ? codeforcesFacts : null } : null}
        />
      </section>

      <section aria-labelledby="github-evidence" className="space-y-4">
        <h2 id="github-evidence" className="text-lg font-semibold">
          GitHub evidence
        </h2>
        {report ? (
          <Report result={report} initialRole={firstRole} interviewQuestions />
        ) : candidate.githubUsername ? (
          <Card className="p-5">
            <p className="text-sm text-muted-foreground">@{candidate.githubUsername} hasn&apos;t been analyzed yet. It takes about 20 seconds and shows their score, the evidence behind it, and how they fit each job.</p>
            <div className="mt-4">
              <AnalyzeGithubButton username={candidate.githubUsername} />
            </div>
          </Card>
        ) : (
          <p className="text-sm text-muted-foreground">Add a GitHub username in Details to see the evidence in their code.</p>
        )}
      </section>
    </div>
  );
}
