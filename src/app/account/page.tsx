import type { Metadata } from "next";
import Link from "next/link";
import { DeleteAccount } from "@/components/privacy/delete-account";
import { AppShell } from "@/components/shell/app-shell";
import { PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { requireSessionUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Account", robots: { index: false } };

export default async function AccountPage() {
  const user = await requireSessionUser("/account");
  return (
    <AppShell user={user}>
      <PageHeader icon="trust" path="workspace / account" title="Account">
        What DevPulse knows about you, and how to delete it.
      </PageHeader>
      <div className="max-w-2xl space-y-6">
        <Card className="p-6">
          <h2 className="text-sm font-semibold">From your Google account</h2>
          <dl className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[6rem_1fr]">
            <dt className="text-muted-foreground">Name</dt>
            <dd>{user.name}</dd>
            <dt className="text-muted-foreground">Email</dt>
            <dd className="break-all">{user.email}</dd>
          </dl>
          <form action="/api/auth/logout" method="post" className="mt-5">
            <Button type="submit" variant="outline" size="sm">
              Log out
            </Button>
          </form>
        </Card>
        <Card className="p-6">
          <h2 className="text-sm font-semibold">Delete your account</h2>
          <p className="mb-5 mt-2 text-sm text-muted-foreground">
            Deletes your name, email, sessions, analysis history, roadmaps and recruiter links. Recruiter links you shared stop working. Reports about GitHub profiles are public and stay; if one is about you,{" "}
            <Link href="/remove-report" className="text-accent underline underline-offset-2">
              remove your report
            </Link>{" "}
            separately.
          </p>
          <DeleteAccount />
        </Card>
      </div>
    </AppShell>
  );
}
