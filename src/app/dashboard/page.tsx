import type { Metadata } from "next";
import { Analyzer } from "@/components/analyzer/analyzer";
import { SiteFooter, SiteHeader } from "@/components/site-header";
import { requireSessionUser } from "@/lib/auth";
import { listHistory } from "@/lib/history";

export const metadata: Metadata = { title: "Dashboard", robots: { index: false } };

export default async function DashboardPage() {
  // Auth is checked here, next to the data, rather than only in middleware.
  const user = await requireSessionUser();
  const history = await listHistory(user.userId);

  return (
    <>
      <SiteHeader signedIn />
      <main id="main" className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
        <div data-print-hide>
        <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-subtle-foreground">Welcome, {user.name.split(" ")[0]}</p>
        <h1 className="mt-2 font-display text-4xl tracking-tight sm:text-5xl">Analyze a developer</h1>
        <p className="mt-3 max-w-2xl text-muted-foreground">
          Enter any public GitHub username. You&apos;ll get a score with the evidence behind every point, and a link you can share.
        </p>
        </div>
        <div className="mt-8">
          <Analyzer initialHistory={history} />
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
