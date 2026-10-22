import { ArrowRight, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "@/components/site-header";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { CreateWorkspaceForm } from "@/components/workspace/create-workspace-form";
import { requireSessionUser } from "@/lib/auth";
import { listWorkspaces } from "@/lib/workspace";
import { ROLE_LABELS } from "@/lib/workspace-rules";

export const metadata: Metadata = { title: "Workspaces", robots: { index: false } };

export default async function WorkspacesPage() {
  const user = await requireSessionUser();
  const workspaces = await listWorkspaces(user.userId);

  return (
    <>
      <SiteHeader signedIn />
      <main id="main" className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
        <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-subtle-foreground">Hiring</p>
        <h1 className="mt-2 font-display text-4xl tracking-tight sm:text-5xl">Your workspaces</h1>
        <p className="mt-3 max-w-2xl text-muted-foreground">
          A workspace is where your team hires: jobs, candidates, and every piece of evidence about them, shared with the people you invite.
        </p>

        {workspaces.length > 0 && (
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-label="Workspaces">
            {workspaces.map((workspace) => (
              <li key={workspace.slug}>
                <Link href={`/w/${workspace.slug}`} className="group block h-full rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                  <Card className="flex h-full flex-col gap-3 p-5 transition-colors group-hover:border-border-strong">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="font-medium">{workspace.name}</h2>
                      <Badge variant={workspace.role === "owner" ? "accent" : "default"}>{ROLE_LABELS[workspace.role]}</Badge>
                    </div>
                    <p className="mt-auto flex items-center justify-between text-sm text-muted-foreground">
                      <span className="inline-flex items-center gap-1.5">
                        <Users aria-hidden="true" className="size-4" />
                        {workspace.memberCount} {workspace.memberCount === 1 ? "member" : "members"}
                      </span>
                      <ArrowRight aria-hidden="true" className="size-4 transition-transform group-hover:translate-x-0.5" />
                    </p>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
        )}

        <Card className="mt-8 max-w-2xl p-5 sm:p-6">
          <h2 className="text-base font-semibold">{workspaces.length === 0 ? "Create your first workspace" : "Create another workspace"}</h2>
          <div className="mt-4">
            <CreateWorkspaceForm />
          </div>
        </Card>
      </main>
      <SiteFooter />
    </>
  );
}
