import type { Metadata } from "next";
import { type MemberRow, type PendingInvite, WorkspaceSettings } from "@/components/workspace/workspace-settings";
import { prisma } from "@/lib/prisma";
import { requireWorkspacePage } from "@/lib/workspace";
import { hasRole } from "@/lib/workspace-rules";

export const metadata: Metadata = { title: "Workspace settings" };

export default async function WorkspaceSettingsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { org, role, user } = await requireWorkspacePage((await params).slug);

  const [memberships, invites] = await Promise.all([
    prisma.membership.findMany({
      where: { organizationId: org.id },
      orderBy: { createdAt: "asc" },
      select: { role: true, user: { select: { id: true, name: true, email: true, avatar: true } } },
    }),
    hasRole(role, "admin")
      ? prisma.invite.findMany({
          where: { organizationId: org.id, acceptedAt: null, expiresAt: { gt: new Date() } },
          orderBy: { createdAt: "desc" },
          select: { id: true, role: true, expiresAt: true, createdBy: { select: { name: true } } },
        })
      : Promise.resolve([]),
  ]);

  const members: MemberRow[] = memberships.map(({ role: memberRole, user: member }) => ({
    userId: member.id,
    name: member.name,
    email: member.email,
    avatar: member.avatar,
    role: memberRole,
  }));
  const pending: PendingInvite[] = invites.map((invite) => ({
    id: invite.id,
    role: invite.role,
    expiresAt: invite.expiresAt.toISOString(),
    createdBy: invite.createdBy.name,
  }));

  return <WorkspaceSettings slug={org.slug} name={org.name} role={role} selfId={user.userId} members={members} invites={pending} />;
}
