import type { Metadata } from "next";
import { Shortlister } from "@/components/shortlist/shortlister";
import { SiteFooter, SiteHeader } from "@/components/site-header";
import { isRoleId } from "@/engine/roles";
import { requireSessionUser } from "@/lib/auth";
import { listImportTargets } from "@/lib/hiring";
import { parseUsernames } from "@/lib/shortlist";

export const metadata: Metadata = { title: "Shortlist", robots: { index: false } };

export default async function ShortlistPage({ searchParams }: { searchParams: Promise<{ u?: string | string[]; role?: string | string[] }> }) {
  const user = await requireSessionUser();
  const { u, role } = await searchParams;
  // Only valid usernames from the URL are pre-filled (and auto-run).
  const initial = typeof u === "string" ? parseUsernames(u).usernames.join(", ") : "";
  const initialRole = typeof role === "string" && isRoleId(role) ? role : "general";
  const importTargets = await listImportTargets(user.userId);

  return (
    <>
      <SiteHeader signedIn />
      <main id="main" className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
        <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-subtle-foreground">Shortlist</p>
        <h1 className="mt-2 font-display text-4xl tracking-tight sm:text-5xl">Rank candidates for a role</h1>
        <p className="mt-3 max-w-2xl text-muted-foreground">
          Paste up to ten GitHub usernames, optionally with a job description. Everyone is scored by the same deterministic engine and ranked side by
          side; export the result as CSV.
        </p>
        <div className="mt-8">
          <Shortlister initialUsernames={initial} initialRole={initialRole} importTargets={importTargets} />
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
