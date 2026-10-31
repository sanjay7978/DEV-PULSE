import type { Metadata } from "next";
import { RoadmapList } from "@/components/roadmap/roadmap-list";
import { SiteFooter, SiteHeader } from "@/components/site-header";
import { requireSessionUser } from "@/lib/auth";
import { roadmapSummaries } from "@/services/roadmaps";

export const metadata: Metadata = { title: "Roadmaps", robots: { index: false } };

export default async function RoadmapsPage() {
  const user = await requireSessionUser();
  const roadmaps = await roadmapSummaries(user.userId);

  return (
    <>
      <SiteHeader signedIn />
      <main id="main" className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
        <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-subtle-foreground">Roadmaps</p>
        <h1 className="mt-2 font-display text-4xl tracking-tight sm:text-5xl">Close the gap</h1>
        <p className="mt-3 max-w-2xl text-muted-foreground">
          Your plans for the jobs you&apos;re aiming at. Progress comes from your code: push the work, re-check, and milestones turn green.
        </p>
        <div className="mt-8">
          <RoadmapList initial={roadmaps} />
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
