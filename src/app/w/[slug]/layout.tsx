import { SiteFooter, SiteHeader } from "@/components/site-header";
import { Badge } from "@/components/ui/badge";
import { WorkspaceTabs } from "@/components/workspace/workspace-tabs";
import { requireWorkspacePage } from "@/lib/workspace";
import { ROLE_LABELS } from "@/lib/workspace-rules";

export const metadata = { robots: { index: false } };

export default async function WorkspaceLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const { org, role } = await requireWorkspacePage((await params).slug);

  return (
    <>
      <SiteHeader signedIn />
      <main id="main" className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-12">
        <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-subtle-foreground">Workspace</p>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="font-display text-4xl tracking-tight sm:text-5xl">{org.name}</h1>
          <Badge variant={role === "owner" ? "accent" : "default"}>{ROLE_LABELS[role]}</Badge>
        </div>
        <div className="mt-6">
          <WorkspaceTabs slug={org.slug} />
        </div>
        <div className="mt-8">{children}</div>
      </main>
      <SiteFooter />
    </>
  );
}
