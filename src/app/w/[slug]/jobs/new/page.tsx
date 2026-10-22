import type { Metadata } from "next";
import { JobForm } from "@/components/hiring/job-form";
import { requireWorkspacePage } from "@/lib/workspace";

export const metadata: Metadata = { title: "New job" };

export default async function NewJobPage({ params }: { params: Promise<{ slug: string }> }) {
  const { org } = await requireWorkspacePage((await params).slug);
  return (
    <div className="space-y-6">
      <h2 className="text-lg font-semibold">New job</h2>
      <JobForm slug={org.slug} />
    </div>
  );
}
