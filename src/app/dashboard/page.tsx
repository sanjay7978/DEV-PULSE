import type { Metadata } from "next";
import { Analyzer } from "@/components/analyzer/analyzer";
import { AppShell } from "@/components/shell/app-shell";
import { PageHeader } from "@/components/shell/page-header";
import { requireSessionUser } from "@/lib/auth";
import { githubUsernameSchema } from "@/lib/schemas";
import { listHistory } from "@/lib/history";

export const metadata: Metadata = { title: "Dashboard", robots: { index: false } };

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ u?: string }> }) {
  // Auth is checked here, next to the data, rather than only in middleware.
  const username = githubUsernameSchema.safeParse((await searchParams).u);
  const user = await requireSessionUser(username.success ? `/dashboard?u=${encodeURIComponent(username.data)}` : "/dashboard");
  const history = await listHistory(user.userId);

  return (
    <>
      <AppShell user={user}>
        <PageHeader icon="dashboard" path={`${user.name.split(" ")[0]?.toLowerCase() ?? "you"} / dashboard`} title="Analyze a developer">
          Welcome, {user.name.split(" ")[0]}. Enter any public GitHub username: you&apos;ll get a score with the evidence behind every point, and a link you can share.
        </PageHeader>
        <div>
          <Analyzer initialHistory={history} />
        </div>
      </AppShell>
    </>
  );
}
