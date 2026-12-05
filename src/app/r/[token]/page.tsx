import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { CandidateBrief } from "@/components/brief/candidate-brief";
import { AppShell } from "@/components/shell/app-shell";
import { getStoredReport } from "@/lib/analysis-cache";
import { getSessionUser } from "@/lib/auth";
import { briefData } from "@/lib/recruiter-brief";
import { getLinkByToken } from "@/lib/recruiter-link-store";
import { getScoreHistory } from "@/lib/score-history";

type Params = Promise<{ token: string }>;

// Revocation must take effect at once: never cache this page.
export const dynamic = "force-dynamic";

const loadBrief = cache(async (token: string) => {
  const link = await getLinkByToken(token);
  if (!link) return null;
  const report = await getStoredReport(link.username);
  if (!report) return null;
  const history = await getScoreHistory(link.username).catch(() => []);
  return briefData(report, { role: link.role, resume: link.resume, resumeCheckedAt: link.resumeCheckedAt, history });
});

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const brief = await loadBrief((await params).token);
  const robots = { index: false, follow: false, nocache: true };
  if (!brief) return { title: "Link not found", robots };
  const title = `${brief.name}: candidate brief`;
  const description = `DevPulse score ${brief.score}/100, from public GitHub code: ${brief.projects.map((project) => project.name).join(", ")}.`;
  return { title, description, robots, referrer: "no-referrer", openGraph: { title: `${title} · DevPulse`, description } };
}

/** A private recruiter link: one calm page with the score, the strongest code and an optional resume check. */
export default async function BriefPage({ params }: { params: Params }) {
  const brief = await loadBrief((await params).token);
  if (!brief) notFound();
  const user = await getSessionUser();
  return (
    <AppShell user={user}>
      <CandidateBrief brief={brief} />
    </AppShell>
  );
}
