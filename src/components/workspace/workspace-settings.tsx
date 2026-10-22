"use client";

import { Check, Copy, Link2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { errorMessage, hireRequest } from "@/lib/hire-client";
import { type InviteResponse, inviteResponseSchema, workspaceResponseSchema } from "@/lib/hire-schemas";
import {
  canChangeRole,
  canLeave,
  canRemoveMember,
  hasRole,
  invitableRoles,
  keepsAnOwner,
  ROLE_LABELS,
  WORKSPACE_NAME_MAX,
  WORKSPACE_NAME_MIN,
  WORKSPACE_ROLES,
  type WorkspaceRoleId,
} from "@/lib/workspace-rules";

export interface MemberRow {
  userId: string;
  name: string;
  email: string;
  avatar: string | null;
  role: WorkspaceRoleId;
}

export interface PendingInvite {
  id: string;
  role: WorkspaceRoleId;
  expiresAt: string;
  createdBy: string;
}

interface Props {
  slug: string;
  name: string;
  role: WorkspaceRoleId;
  selfId: string;
  members: MemberRow[];
  invites: PendingInvite[];
}

const selectClass =
  "h-9 rounded-md border border-input bg-card px-2 text-sm outline-none focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50";

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <Card className="p-5 sm:p-6">
      <h2 className="text-base font-semibold">{title}</h2>
      {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      <div className="mt-4">{children}</div>
    </Card>
  );
}

export function WorkspaceSettings({ slug, name, role, selfId, members, invites }: Props) {
  const ownerCount = members.filter((member) => member.role === "owner").length;
  return (
    <div className="space-y-6">
      {hasRole(role, "admin") && <RenameSection slug={slug} name={name} />}
      <MembersSection slug={slug} role={role} selfId={selfId} members={members} ownerCount={ownerCount} />
      {hasRole(role, "admin") && <InviteSection slug={slug} role={role} invites={invites} />}
      {role === "owner" && <DeleteSection slug={slug} />}
    </div>
  );
}

function RenameSection({ slug, name }: { slug: string; name: string }) {
  const router = useRouter();
  const [value, setValue] = useState(name);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setMessage(null);
    try {
      await hireRequest(`/api/workspaces/${slug}`, { method: "PATCH", body: { name: value }, schema: workspaceResponseSchema });
      setMessage({ ok: true, text: "Saved" });
      router.refresh();
    } catch (error) {
      setMessage({ ok: false, text: errorMessage(error) });
    } finally {
      setPending(false);
    }
  }

  return (
    <Section title="Workspace name" description={`Links keep working after a rename: the address stays /w/${slug}.`}>
      <form onSubmit={onSubmit} className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <label htmlFor="rename-workspace" className="sr-only">
          Workspace name
        </label>
        <Input id="rename-workspace" value={value} onChange={(event) => setValue(event.target.value)} minLength={WORKSPACE_NAME_MIN} maxLength={WORKSPACE_NAME_MAX} required />
        <Button type="submit" variant="outline" disabled={pending || value.trim() === name}>
          {pending ? "Saving…" : "Save"}
        </Button>
        {message && (
          <span role="status" className={message.ok ? "text-sm text-primary" : "text-sm text-danger"}>
            {message.text}
          </span>
        )}
      </form>
    </Section>
  );
}

function MembersSection({ slug, role, selfId, members, ownerCount }: { slug: string; role: WorkspaceRoleId; selfId: string; members: MemberRow[]; ownerCount: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(userId: string, action: () => Promise<unknown>, after?: () => void) {
    setBusy(userId);
    setError(null);
    try {
      await action();
      if (after) after();
      else router.refresh();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Section title="Members" description={`${members.length} ${members.length === 1 ? "person" : "people"} in this workspace.`}>
      {error && <Alert className="mb-4">{error}</Alert>}
      <ul className="divide-y divide-border" aria-label="Members">
        {members.map((member) => {
          const isSelf = member.userId === selfId;
          const editableRole = canChangeRole(role, { isSelf });
          const removable = !isSelf && canRemoveMember(role, member.role);
          const leavable = isSelf && canLeave(member.role, ownerCount);
          return (
            <li key={member.userId} className="flex flex-wrap items-center gap-3 py-3" data-testid="member-row">
              {member.avatar ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={member.avatar} alt="" className="size-9 rounded-full" referrerPolicy="no-referrer" />
              ) : (
                <span aria-hidden="true" className="grid size-9 place-items-center rounded-full bg-muted text-sm font-medium">
                  {member.name.slice(0, 1).toUpperCase()}
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">
                  {member.name} {isSelf && <span className="font-normal text-muted-foreground">(you)</span>}
                </p>
                <p className="truncate text-xs text-muted-foreground">{member.email}</p>
              </div>
              {editableRole ? (
                <>
                  <label htmlFor={`role-${member.userId}`} className="sr-only">
                    Role for {member.name}
                  </label>
                  <select
                    id={`role-${member.userId}`}
                    className={selectClass}
                    value={member.role}
                    disabled={busy !== null}
                    onChange={(event) => {
                      const next = event.target.value as WorkspaceRoleId;
                      if (!keepsAnOwner(member.role, next, ownerCount)) {
                        setError("A workspace needs at least one owner.");
                        return;
                      }
                      void run(member.userId, () => hireRequest(`/api/workspaces/${slug}/members/${member.userId}`, { method: "PATCH", body: { role: next } }));
                    }}
                  >
                    {WORKSPACE_ROLES.map((option) => (
                      <option key={option} value={option}>
                        {ROLE_LABELS[option]}
                      </option>
                    ))}
                  </select>
                </>
              ) : (
                <Badge variant={member.role === "owner" ? "accent" : "default"}>{ROLE_LABELS[member.role]}</Badge>
              )}
              {removable && (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy !== null}
                  onClick={() => {
                    if (!window.confirm(`Remove ${member.name} from this workspace?`)) return;
                    void run(member.userId, () => hireRequest(`/api/workspaces/${slug}/members/${member.userId}`, { method: "DELETE" }));
                  }}
                >
                  Remove
                </Button>
              )}
              {leavable && (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy !== null}
                  onClick={() => {
                    if (!window.confirm("Leave this workspace? You'll need a new invite to come back.")) return;
                    void run(member.userId, () => hireRequest(`/api/workspaces/${slug}/members/${member.userId}`, { method: "DELETE" }), () => router.push("/w"));
                  }}
                >
                  Leave
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {ownerCount === 1 && members.find((member) => member.userId === selfId)?.role === "owner" && members.length > 1 && (
        <p className="mt-3 text-xs text-muted-foreground">You&apos;re the only owner. Make someone else an owner before you can leave.</p>
      )}
    </Section>
  );
}

function InviteSection({ slug, role, invites }: { slug: string; role: WorkspaceRoleId; invites: PendingInvite[] }) {
  const router = useRouter();
  const options = invitableRoles(role);
  const [inviteRole, setInviteRole] = useState<WorkspaceRoleId>("member");
  const [created, setCreated] = useState<InviteResponse | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create() {
    setPending(true);
    setError(null);
    setCopied(false);
    try {
      const invite = await hireRequest(`/api/workspaces/${slug}/invites`, { method: "POST", body: { role: inviteRole }, schema: inviteResponseSchema });
      setCreated(invite);
      router.refresh();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setPending(false);
    }
  }

  async function revoke(id: string) {
    setError(null);
    try {
      await hireRequest(`/api/workspaces/${slug}/invites/${id}`, { method: "DELETE" });
      if (created?.id === id) setCreated(null);
      router.refresh();
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <Section title="Invite people" description="Each link works once and expires after 7 days. Send it to a teammate yourself.">
      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor="invite-role" className="text-sm">
          Join as
        </label>
        <select id="invite-role" className={selectClass} value={inviteRole} onChange={(event) => setInviteRole(event.target.value as WorkspaceRoleId)}>
          {options.map((option) => (
            <option key={option} value={option}>
              {ROLE_LABELS[option]}
            </option>
          ))}
        </select>
        <Button onClick={create} disabled={pending}>
          <Link2 aria-hidden="true" className="size-4" />
          {pending ? "Creating…" : "Create invite link"}
        </Button>
      </div>

      {created && (
        <div className="mt-4 rounded-lg border border-primary/30 bg-primary-soft p-4">
          <p className="text-sm font-medium">Invite link for a new {ROLE_LABELS[created.role].toLowerCase()}</p>
          <p className="mt-1 text-xs text-muted-foreground">Copy it now: for security, it isn&apos;t shown again.</p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <label htmlFor="invite-url" className="sr-only">
              Invite link
            </label>
            <Input id="invite-url" readOnly value={created.url} onFocus={(event) => event.target.select()} className="font-mono text-xs" />
            <Button variant="outline" onClick={() => copy(created.url)}>
              {copied ? <Check aria-hidden="true" className="size-4" /> : <Copy aria-hidden="true" className="size-4" />}
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
        </div>
      )}

      {error && <Alert className="mt-4">{error}</Alert>}

      {invites.length > 0 && (
        <div className="mt-6">
          <h3 className="text-sm font-medium">Unused links</h3>
          <ul className="mt-2 divide-y divide-border" aria-label="Unused invite links">
            {invites.map((invite) => (
              <li key={invite.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm" data-testid="invite-row">
                <span>
                  {ROLE_LABELS[invite.role]} · created by {invite.createdBy} ·{" "}
                  <span className="text-muted-foreground">expires {new Date(invite.expiresAt).toLocaleDateString()}</span>
                </span>
                <Button variant="ghost" size="sm" onClick={() => revoke(invite.id)}>
                  Revoke
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Section>
  );
}

function DeleteSection({ slug }: { slug: string }) {
  const router = useRouter();
  const [confirmSlug, setConfirmSlug] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      await hireRequest(`/api/workspaces/${slug}`, { method: "DELETE", body: { confirmSlug } });
      router.push("/w");
      router.refresh();
    } catch (caught) {
      setError(errorMessage(caught));
      setPending(false);
    }
  }

  return (
    <Section title="Delete workspace" description="Permanently deletes the workspace and everything in it for every member. This can't be undone.">
      <form onSubmit={onSubmit} className="space-y-3">
        <label htmlFor="confirm-delete" className="text-sm">
          Type <span className="font-mono font-medium">{slug}</span> to confirm
        </label>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Input id="confirm-delete" value={confirmSlug} onChange={(event) => setConfirmSlug(event.target.value)} autoComplete="off" />
          <Button type="submit" variant="outline" className="border-danger/40 text-danger hover:bg-danger-soft" disabled={pending || confirmSlug !== slug}>
            {pending ? "Deleting…" : "Delete workspace"}
          </Button>
        </div>
        {error && <Alert>{error}</Alert>}
      </form>
    </Section>
  );
}
