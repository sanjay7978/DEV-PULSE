import type { Metadata } from "next";
import { AppShell } from "@/components/shell/app-shell";
import { PageHeader } from "@/components/shell/page-header";
import { VersusForm } from "@/components/versus/versus-form";
import { requireSessionUser } from "@/lib/auth";
import { githubUsernameSchema } from "@/lib/schemas";

export const metadata: Metadata = { title: "Versus", robots: { index: false } };

function param(value: string | string[] | undefined): string {
  const parsed = githubUsernameSchema.safeParse(typeof value === "string" ? value : "");
  return parsed.success ? parsed.data : "";
}

export default async function VersusPage({ searchParams }: { searchParams: Promise<{ a?: string | string[]; b?: string | string[] }> }) {
  const user = await requireSessionUser();
  const { a, b } = await searchParams;
  return (
    <AppShell user={user}>
      <PageHeader icon="versus" path="workspace / versus" title="Versus mode">
        Pick two developers and watch them battle over six rounds. Every round is won with evidence from public code, never keywords, and the result is a link you can share.
      </PageHeader>
      <VersusForm initialA={param(a)} initialB={param(b)} />
    </AppShell>
  );
}
