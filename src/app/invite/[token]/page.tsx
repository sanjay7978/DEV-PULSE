import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { JoinWorkspaceButton } from "@/components/workspace/join-workspace-button";
import { getSessionUser } from "@/lib/auth";
import { lookupInvite } from "@/lib/workspace";

// The token is a secret: keep this page out of search engines and referrers.
export const metadata: Metadata = { title: "Join a workspace", robots: { index: false }, referrer: "no-referrer" };

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [user, invite] = await Promise.all([getSessionUser(), lookupInvite(token)]);

  return (
    <>
      <SiteHeader signedIn={user !== null} />
      <main id="main" className="mx-auto grid w-full max-w-6xl place-items-center px-4 py-16 sm:px-6">
        <Card className="w-full max-w-md p-8 text-center">
          {invite.status === "valid" ? (
            <>
              <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-subtle-foreground">You&apos;re invited</p>
              <h1 className="mt-3 font-display text-3xl tracking-tight">{invite.org.name}</h1>
              <p className="mt-3 text-sm text-muted-foreground">
                {invite.invitedBy} invited you to join as {invite.role === "admin" ? "an admin" : "a member"}.
              </p>
              <div className="mt-6">
                {user ? (
                  <JoinWorkspaceButton token={token} workspaceName={invite.org.name} />
                ) : (
                  <Button asChild className="w-full">
                    <a href={`/api/auth/login?next=${encodeURIComponent(`/invite/${token}`)}`}>Sign in with Google to join</a>
                  </Button>
                )}
              </div>
            </>
          ) : (
            <>
              <h1 className="text-xl font-semibold">This invite link doesn&apos;t work</h1>
              <p className="mt-2 text-sm text-muted-foreground">It may have expired, been used already, or been revoked. Ask the person who sent it for a new one.</p>
              <Button asChild variant="outline" className="mt-6">
                <Link href={user ? "/w" : "/"}>{user ? "Your workspaces" : "Go home"}</Link>
              </Button>
            </>
          )}
        </Card>
      </main>
      <SiteFooter />
    </>
  );
}
