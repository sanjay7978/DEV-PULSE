import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ProofDrawer } from "@/components/report/proof/proof-drawer";
import { ProofProvider } from "@/components/report/proof/proof-context";
import { RoadmapView } from "@/components/roadmap/roadmap-view";
import { AppShell } from "@/components/shell/app-shell";
import { getStoredReport } from "@/lib/analysis-cache";
import { requireSessionUser } from "@/lib/auth";
import { getRoadmap } from "@/lib/roadmap-store";
import { buildRoadmap } from "@/lib/skill-roadmap";

export const metadata: Metadata = { title: "Roadmap", robots: { index: false } };

/** One saved roadmap, rebuilt from its requirements and the latest stored report. Owner only: anyone else gets a 404. */
export default async function RoadmapPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireSessionUser(`/roadmap/${encodeURIComponent(id)}`);
  const roadmap = await getRoadmap(user.userId, id);
  if (!roadmap) notFound();
  const report = await getStoredReport(roadmap.username);

  return (
    <>
      <AppShell user={user}>
        <p className="mb-6 text-sm" data-print-hide>
          <Link href="/roadmap" className="text-muted-foreground hover:text-foreground hover:underline">
            ← All roadmaps
          </Link>
        </p>
        {report ? (
          <ProofProvider report={report}>
            <RoadmapView
              id={roadmap.id}
              title={roadmap.title}
              username={report.profile.username}
              roadmap={buildRoadmap(roadmap.requirements, report, { fromResume: roadmap.source === "three-way" })}
              fromResume={roadmap.source === "three-way"}
              analyzedAt={report.meta.analyzedAt}
            />
            <ProofDrawer signedIn syncHash={false} />
          </ProofProvider>
        ) : (
          <div className="rounded-xl border border-border p-8">
            <h1 className="font-display text-3xl">{roadmap.title}</h1>
            <p className="mt-3 text-muted-foreground">
              There&apos;s no stored report for @{roadmap.username} any more.{" "}
              <Link href={`/dashboard?u=${encodeURIComponent(roadmap.username)}`} className="text-primary underline">
                Analyze it again
              </Link>{" "}
              to see this roadmap&apos;s progress.
            </p>
          </div>
        )}
      </AppShell>
    </>
  );
}
