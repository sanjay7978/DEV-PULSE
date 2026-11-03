import type { Metadata } from "next";
import { Analyzer } from "@/components/analyzer/analyzer";
import { AppShell } from "@/components/shell/app-shell";
import { PageHeader } from "@/components/shell/page-header";
import { requireSessionUser } from "@/lib/auth";
import { listHistory } from "@/lib/history";

export const metadata: Metadata = { title: "Dashboard", robots: { index: false } };

export default async function DashboardPage() {
  // Auth is checked here, next to the data, rather than only in middleware.
  const user = await requireSessionUser();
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
