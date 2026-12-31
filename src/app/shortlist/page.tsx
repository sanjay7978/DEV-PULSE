import type { Metadata } from "next";
import { Shortlister } from "@/components/shortlist/shortlister";
import { AppShell } from "@/components/shell/app-shell";
import { PageHeader } from "@/components/shell/page-header";
import { isRoleId } from "@/engine/roles";
import { requireSessionUser } from "@/lib/auth";
import { parseUsernames } from "@/lib/shortlist";

export const metadata: Metadata = { title: "Shortlist", robots: { index: false } };

export default async function ShortlistPage({ searchParams }: { searchParams: Promise<{ u?: string | string[]; role?: string | string[] }> }) {
  const { u, role } = await searchParams;
  // Only valid usernames from the URL are pre-filled (and auto-run).
  const initial = typeof u === "string" ? parseUsernames(u).usernames.join(", ") : "";
  const initialRole = typeof role === "string" && isRoleId(role) ? role : "general";
  const query = new URLSearchParams();
  if (initial) query.set("u", initial);
  if (initialRole !== "general") query.set("role", initialRole);
  const user = await requireSessionUser(query.size ? `/shortlist?${query}` : "/shortlist");

  return (
    <>
      <AppShell user={user}>
        <PageHeader icon="shortlist" path="workspace / shortlist" title="Rank candidates for a role">
          Paste up to ten GitHub usernames and the job description. Candidates are ranked only by what their public code shows for that job, never by their profile score; export the result as CSV.
        </PageHeader>
        <div>
          <Shortlister initialUsernames={initial} initialRole={initialRole} />
        </div>
      </AppShell>
    </>
  );
}
