import type { Metadata } from "next";
import { Comparer } from "@/components/compare/comparer";
import { AppShell } from "@/components/shell/app-shell";
import { PageHeader } from "@/components/shell/page-header";
import { requireSessionUser } from "@/lib/auth";
import { githubUsernameSchema } from "@/lib/schemas";

export const metadata: Metadata = { title: "Compare developers", robots: { index: false } };

function param(value: string | string[] | undefined): string {
  const parsed = githubUsernameSchema.safeParse(typeof value === "string" ? value : "");
  return parsed.success ? parsed.data : "";
}

export default async function ComparePage({ searchParams }: { searchParams: Promise<{ a?: string | string[]; b?: string | string[]; mode?: string | string[] }> }) {
  const { a, b, mode } = await searchParams;
  const query = new URLSearchParams();
  if (param(a)) query.set("a", param(a));
  if (param(b)) query.set("b", param(b));
  if (mode === "battle") query.set("mode", "battle");
  const user = await requireSessionUser(query.size ? `/compare?${query}` : "/compare");

  return (
    <>
      <AppShell user={user}>
        <PageHeader icon="compare" path="workspace / compare" title="Compare two developers">
          Both profiles are scored by the same deterministic engine. Switch the role to see how each one fits a frontend, backend, or ML position.
        </PageHeader>
        <div>
          <Comparer initialA={param(a)} initialB={param(b)} initialMode={mode === "battle" ? "battle" : "side"} />
        </div>
      </AppShell>
    </>
  );
}
