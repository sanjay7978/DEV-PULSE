"use client";

import { Check, Copy, ExternalLink, Link2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { ResumeInput, useResumeInput } from "@/components/resume/resume-input";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { ROLE_PRESETS, type RoleId } from "@/engine/roles";
import { apiErrorSchema, createRecruiterLinkResponseSchema, type RecruiterLinkSummaryDto, recruiterLinkListSchema } from "@/lib/schemas";

/** Opens the recruiter link dialog; `{ resume: true }` starts with "Attach a resume check" on. */
export const OPEN_RECRUITER_LINK_EVENT = "devpulse:open-recruiter-link";
export const openRecruiterLink = (options: { resume?: boolean } = {}) => window.dispatchEvent(new CustomEvent(OPEN_RECRUITER_LINK_EVENT, { detail: options }));

const ROLES = (Object.keys(ROLE_PRESETS) as RoleId[]).map((id) => [id, ROLE_PRESETS[id].label] as const);
const formatDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { dateStyle: "medium" });

async function errorText(response: Response, fallback: string): Promise<string> {
  const body = apiErrorSchema.safeParse(await response.json().catch(() => null));
  return body.success ? body.data.error.message : fallback;
}

async function copyLink(url: string): Promise<boolean> {
  try {
    if (!navigator.clipboard) return false;
    await navigator.clipboard.writeText(url);
    return true;
  } catch {
    return false;
  }
}

function LinkValue({ url }: { url: string }) {
  return (
    <input
      aria-label="Recruiter link URL"
      className="w-full rounded-md border border-border bg-background px-2 py-1.5 font-mono text-xs"
      onFocus={(event) => event.currentTarget.select()}
      readOnly
      value={url}
    />
  );
}

function CopyButton({ url }: { url: string }) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  const [fullUrl, setFullUrl] = useState("");

  async function copy() {
    const absolute = new URL(url, window.location.origin).toString();
    setFullUrl(absolute);
    const copied = await copyLink(absolute);
    setStatus(copied ? "copied" : "failed");
    if (copied) window.setTimeout(() => setStatus((current) => current === "copied" ? "idle" : current), 1500);
  }

  return (
    <>
      <Button type="button" variant="ghost" size="sm" onClick={() => void copy()} aria-label={status === "copied" ? "Link copied" : "Copy link"}>
        {status === "copied" ? <Check aria-hidden="true" className="size-3.5 text-primary" /> : <Copy aria-hidden="true" className="size-3.5" />}
      </Button>
      {status === "failed" && (
        <div className="order-last w-full">
          <p role="status" className="mb-1 text-xs text-muted-foreground">Clipboard unavailable. Select and copy the URL.</p>
          <LinkValue url={fullUrl} />
        </div>
      )}
    </>
  );
}

/**
 * "Recruiter link": a private one-page brief (/r/<token>) to send with an
 * application, optionally with a resume check. Signed-in owners only; mounted
 * by the hero on real reports.
 */
export function RecruiterLinks({ username }: { username: string }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const resume = useResumeInput();
  const [role, setRole] = useState<RoleId>("general");
  const [attach, setAttach] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ path: string; url: string; copied: boolean } | null>(null);
  const [links, setLinks] = useState<RecruiterLinkSummaryDto[] | null>(null);

  const load = useCallback(async () => {
    const response = await fetch("/api/recruiter-links", { cache: "no-store" });
    const parsed = recruiterLinkListSchema.safeParse(response.ok ? await response.json() : null);
    setLinks(parsed.success ? parsed.data.links : []);
  }, []);

  useEffect(() => {
    const open = (event: Event) => {
      const detail = (event as CustomEvent<{ resume?: boolean }>).detail;
      if (detail?.resume) setAttach(true);
      setError(null);
      setCreated(null);
      dialogRef.current?.showModal();
      void load();
    };
    window.addEventListener(OPEN_RECRUITER_LINK_EVENT, open);
    return () => window.removeEventListener(OPEN_RECRUITER_LINK_EVENT, open);
  }, [load]);

  async function create() {
    setError(null);
    if (attach && !resume.ready) {
      setError("Add the resume (a PDF or the pasted text), or turn off the resume check.");
      return;
    }
    setBusy(true);
    try {
      const form = new FormData();
      form.set("username", username);
      form.set("role", role);
      form.set("attachResume", attach ? "1" : "0");
      if (attach) resume.appendTo(form);
      const response = await fetch("/api/recruiter-links", { method: "POST", body: form });
      if (!response.ok) {
        setError(await errorText(response, "Couldn't create the link. Please try again."));
        return;
      }
      const link = createRecruiterLinkResponseSchema.parse(await response.json());
      const url = new URL(link.url, window.location.origin).toString();
      const copied = await copyLink(url);
      setCreated({ path: link.url, url, copied });
      toast(copied ? "Recruiter link created and copied" : "Recruiter link created");
      void load();
    } catch {
      setError("Couldn't create the link. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function revoke(id: string) {
    const response = await fetch(`/api/recruiter-links/${encodeURIComponent(id)}`, { method: "DELETE" });
    if (response.ok) {
      toast("Link revoked: it no longer opens");
      void load();
    } else toast(await errorText(response, "Couldn't revoke the link."));
  }

  const active = (links ?? []).filter((link) => !link.revoked && Date.parse(link.expiresAt) > Date.now());

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="recruiter-link-title"
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(38rem,calc(100vw-2rem))] overflow-y-auto rounded-xl border border-border bg-card p-0 text-foreground shadow-float backdrop:bg-black/50 dialog-in"
      data-testid="recruiter-link-dialog"
      onClick={(event) => {
        if (event.target === dialogRef.current) dialogRef.current?.close();
      }}
    >
      <div className="p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="recruiter-link-title" className="text-lg font-semibold">
              Recruiter link
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Share the score, code evidence and an optional resume check in a one-page brief. Anyone with the link can open it. It expires in 90 days, and you can revoke it at any time.
            </p>
          </div>
          <Button type="button" variant="ghost" size="sm" aria-label="Close" onClick={() => dialogRef.current?.close()}>
            <X aria-hidden="true" className="size-4" />
          </Button>
        </div>

        <div className="mt-5 space-y-4">
          <div>
            <p className="mb-1.5 text-xs font-medium text-muted-foreground">Weight the score for</p>
            <Segmented label="Role" value={role} options={ROLES} onChange={setRole} />
          </div>

          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" checked={attach} onChange={(event) => setAttach(event.target.checked)} className="mt-1" data-testid="attach-resume" />
            <span>
              Attach a resume check
              <span className="block text-xs text-muted-foreground">
                The resume must link to github.com/{username}. It is checked now and only the result is kept (which skills and projects the code backs), never
                the resume itself.
              </span>
            </span>
          </label>
          {attach && <ResumeInput state={resume} disabled={busy} idPrefix="recruiter-resume" rows={6} />}
          {(error ?? resume.error) && (
            <p role="alert" className="text-sm text-danger">
              {error ?? resume.error}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" onClick={() => void create()} disabled={busy} data-testid="create-recruiter-link">
              <Link2 aria-hidden="true" className="size-4" />
              {busy ? (attach ? "Checking the resume…" : "Creating…") : "Create link"}
            </Button>
            {created && (
              <div className="min-w-0 flex-1 space-y-1">
                <a href={created.path} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 break-all font-mono text-xs text-accent hover:underline" data-testid="created-link">
                  {created.path}
                  <ExternalLink aria-hidden="true" className="size-3 shrink-0" />
                </a>
                {!created.copied && (
                  <>
                    <p role="status" className="text-xs text-muted-foreground">Clipboard unavailable. Select and copy the URL.</p>
                    <LinkValue url={created.url} />
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="mt-6 border-t border-border pt-4">
          <h3 className="text-sm font-semibold">Your links</h3>
          {links === null ? (
            <Skeleton className="mt-3 h-10" />
          ) : active.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">No active links yet.</p>
          ) : (
            <ul className="mt-2 divide-y divide-border" data-testid="recruiter-link-list">
              {active.map((link) => (
                <li key={link.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                  <span className="min-w-0 flex-1">
                    <span className="font-mono text-xs">@{link.username}</span>
                    <span className="ml-2 text-xs text-muted-foreground">
                      {ROLE_PRESETS[link.role].label}
                      {link.hasResume ? " · with resume check" : ""} · expires {formatDate(link.expiresAt)}
                    </span>
                  </span>
                  <CopyButton url={link.url} />
                  <a href={link.url} target="_blank" rel="noreferrer" aria-label="Open link" className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground">
                    <ExternalLink aria-hidden="true" className="size-3.5" />
                  </a>
                  <Button type="button" variant="ghost" size="sm" onClick={() => void revoke(link.id)}>
                    Revoke
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </dialog>
  );
}

/** The Resume tab's way in: opens the dialog with "Attach a resume check" on. */
export function RecruiterLinkButton() {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      data-testid="resume-recruiter-link"
      onClick={() => {
        if (document.querySelector('[data-testid="recruiter-link-dialog"]')) openRecruiterLink({ resume: true });
        else toast("Recruiter links are made from your own saved report");
      }}
    >
      <Link2 aria-hidden="true" className="size-4" />
      Send this check to a recruiter
    </Button>
  );
}
