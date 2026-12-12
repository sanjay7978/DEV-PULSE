import type { Metadata } from "next";
import { RoadmapList } from "@/components/roadmap/roadmap-list";
import { AppShell } from "@/components/shell/app-shell";
import { PageHeader } from "@/components/shell/page-header";
import { requireSessionUser } from "@/lib/auth";
import { roadmapSummaries } from "@/services/roadmaps";

export const metadata: Metadata = { title: "Roadmaps", robots: { index: false } };

export default async function RoadmapsPage() {
  const user = await requireSessionUser("/roadmap");
  const roadmaps = await roadmapSummaries(user.userId);

  return (
    <>
      <AppShell user={user}>
        <PageHeader icon="roadmap" path="workspace / roadmaps" title="Close the gap">
          Your plans for the jobs you&apos;re aiming at. Progress comes from your code: push the work, re-check, and milestones turn green.
        </PageHeader>
        <div>
          <RoadmapList initial={roadmaps} />
        </div>
      </AppShell>
    </>
  );
}
