import type { Metadata } from "next";
import { Shortlister } from "@/components/shortlist/shortlister";
import { AppShell } from "@/components/shell/app-shell";
import { PageHeader } from "@/components/shell/page-header";
import { isRoleId } from "@/engine/roles";
import { requireSessionUser } from "@/lib/auth";
import { parseUsernames } from "@/lib/shortlist";

export const metadata: Metadata = { title: "Shortlist", robots: { index: false } };

export default async function ShortlistPage({ searchParams }: { searchParams: Promise<{ u?: string | string[]; role?: string | string[] }> }) {
  const user = await requireSessionUser();
  const { u, role } = await searchParams;
  // Only valid usernames from the URL are pre-filled (and auto-run).
  const initial = typeof u === "string" ? parseUsernames(u).usernames.join(", ") : "";
  const initialRole = typeof role === "string" && isRoleId(role) ? role : "general";

  return (
    <>
      <AppShell user={user}>
        <PageHeader icon="shortlist" path="workspace / shortlist" title="Rank candidates for a role">
          Paste up to ten GitHub usernames, optionally with a job description. Everyone is scored by the same deterministic engine and ranked side by side; export the result as CSV.
        </PageHeader>
        <div>
          <Shortlister initialUsernames={initial} initialRole={initialRole} />
        </div>
      </AppShell>
    </>
  );
}
