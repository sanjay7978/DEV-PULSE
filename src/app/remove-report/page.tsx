import type { Metadata } from "next";
import { RemoveReport } from "@/components/privacy/remove-report";
import { AppShell } from "@/components/shell/app-shell";
import { PageHeader } from "@/components/shell/page-header";
import { getSessionUser } from "@/lib/auth";
import { githubUsernameSchema } from "@/lib/schemas";
import { REPO_URL } from "@/lib/trust";

export const metadata: Metadata = {
  title: "Remove your report",
  description: "Own a GitHub account that has a DevPulse report? Delete it and stop new ones. No DevPulse account needed.",
};

export default async function RemoveReportPage({ searchParams }: { searchParams: Promise<{ u?: string | string[] }> }) {
  const username = githubUsernameSchema.safeParse((await searchParams).u).data ?? "";
  return (
    <AppShell user={await getSessionUser()}>
      <PageHeader icon="trust" path="privacy / remove report" title="Remove your report">
        If the GitHub account is yours, you can delete its report and stop anyone from making a new one. You don&apos;t need a DevPulse account.
      </PageHeader>
      <RemoveReport initialUsername={username} />
      <div className="mt-8 max-w-2xl space-y-3 text-sm text-muted-foreground">
        <h2 className="font-semibold text-foreground">What gets deleted</h2>
        <p>
          The report and its score history, code snippets, diagrams, README passages and interview questions, plus every other user&apos;s history entries, roadmaps and recruiter links about you. Badges and share images can stay in caches for up to a day.
        </p>
        <p>
          We keep your username on a list, only to refuse new reports. You can undo that here in the same way. If you can&apos;t edit the GitHub account any more, <a className="text-accent underline underline-offset-2" href={`${REPO_URL}/issues`} target="_blank" rel="noreferrer">open an issue</a>.
        </p>
      </div>
    </AppShell>
  );
}
