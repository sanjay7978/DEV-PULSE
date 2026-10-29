"use client";

import { AlertTriangle, GitCommitHorizontal, Lightbulb, Loader2, Sparkles, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { claimLabel, parseClaim } from "@/lib/proof";
import { apiErrorSchema, type ProofResponse, proofExplainResponseSchema, proofResponseSchema } from "@/lib/schemas";
import { cn } from "@/lib/utils";
import { CodeView } from "./code-view";
import { itemLabel, OPEN_PROOF_EVENT, type OpenProofDetail, type ProofItem, proofItems, useProofReport } from "./proof-context";

type Loaded = { status: "loading" } | { status: "ready"; proof: ProofResponse } | { status: "error"; message: string };

const keyOf = (item: ProofItem) => `${item.repo}|${item.claim}`;
const HASH_PREFIX = "#proof=";

export function proofHash(item: ProofItem): string {
  return `${HASH_PREFIX}${encodeURIComponent(item.repo)}:${encodeURIComponent(item.claim)}`;
}

export function itemFromHash(hash: string): ProofItem | null {
  if (!hash.startsWith(HASH_PREFIX)) return null;
  const [repo, claim] = hash.slice(HASH_PREFIX.length).split(":").map((part) => decodeURIComponent(part ?? ""));
  return repo && claim && parseClaim(claim) ? { repo, claim } : null;
}

async function readError(response: Response): Promise<string> {
  const body = apiErrorSchema.safeParse(await response.json().catch(() => null));
  return body.success ? body.data.error.message : "Couldn't load this proof. Please try again.";
}

/**
 * The "Show me the code" drawer: the exact lines behind a claim, read from
 * GitHub at a commit, with a plain "why this counts" line and an optional
 * checked AI explanation. Opened by `ProofButton` (or a #proof= link).
 */
export function ProofDrawer({ signedIn, syncHash }: { signedIn: boolean; syncHash: boolean }) {
  const report = useProofReport();
  const dialog = useRef<HTMLDialogElement>(null);
  const previousHash = useRef<string | null>(null);
  const [open, setOpen] = useState<OpenProofDetail | null>(null);
  const [loaded, setLoaded] = useState<Record<string, Loaded>>({});
  const [explaining, setExplaining] = useState<string | null>(null);
  const [explainError, setExplainError] = useState<string | null>(null);
  const username = report?.profile.username ?? "";
  const item = open ? open.items[open.index] : null;
  const current = item ? loaded[keyOf(item)] : undefined;

  const load = useCallback(
    async (target: ProofItem) => {
      const key = keyOf(target);
      setLoaded((state) => (state[key]?.status === "ready" ? state : { ...state, [key]: { status: "loading" } }));
      try {
        const response = await fetch(`/api/proof/${encodeURIComponent(username)}?repo=${encodeURIComponent(target.repo)}&claim=${encodeURIComponent(target.claim)}`);
        if (!response.ok) {
          const message = await readError(response);
          setLoaded((state) => ({ ...state, [key]: { status: "error", message } }));
          return;
        }
        const parsed = proofResponseSchema.safeParse(await response.json());
        setLoaded((state) => ({ ...state, [key]: parsed.success ? { status: "ready", proof: parsed.data } : { status: "error", message: "Couldn't read this proof." } }));
      } catch {
        setLoaded((state) => ({ ...state, [key]: { status: "error", message: "GitHub couldn't be reached. Please try again." } }));
      }
    },
    [username],
  );

  const show = useCallback(
    (detail: OpenProofDetail) => {
      setOpen(detail);
      setExplainError(null);
      if (!dialog.current?.open) dialog.current?.showModal();
      const target = detail.items[detail.index];
      if (syncHash && target) {
        if (previousHash.current === null) previousHash.current = window.location.hash;
        window.history.replaceState(null, "", proofHash(target));
      }
    },
    [syncHash],
  );

  // Open from buttons anywhere in the report.
  useEffect(() => {
    const onOpen = (event: Event) => show((event as CustomEvent<OpenProofDetail>).detail);
    window.addEventListener(OPEN_PROOF_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_PROOF_EVENT, onOpen);
  }, [show]);

  // A shared #proof= link opens straight to that proof.
  useEffect(() => {
    if (!syncHash || !report) return;
    const target = itemFromHash(window.location.hash);
    const claim = target ? parseClaim(target.claim) : null;
    if (!target || !claim) return;
    const { title, items } = proofItems(report, { repo: target.repo, claim });
    if (items.length > 0) {
      previousHash.current = "";
      show({ title, items, index: 0 });
    }
  }, [report, show, syncHash]);

  useEffect(() => {
    if (item && !loaded[keyOf(item)]) void load(item);
  }, [item, load, loaded]);

  function select(index: number) {
    if (!open) return;
    setExplainError(null);
    show({ ...open, index: (index + open.items.length) % open.items.length });
  }

  function onClose() {
    setOpen(null);
    if (syncHash && previousHash.current !== null) {
      window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}${previousHash.current}`);
      previousHash.current = null;
    }
  }

  async function explain() {
    if (!item) return;
    const key = keyOf(item);
    setExplaining(key);
    setExplainError(null);
    try {
      const response = await fetch(`/api/proof/${encodeURIComponent(username)}/explain`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(item),
      });
      if (!response.ok) {
        setExplainError(await readError(response));
        return;
      }
      const parsed = proofExplainResponseSchema.safeParse(await response.json());
      const explanation = parsed.success ? parsed.data.explanation : null;
      if (!explanation) {
        setExplainError(
          parsed.success && parsed.data.status === "rejected"
            ? "The AI's explanation named something that isn't in this code, so it was dropped."
            : "AI explanations aren't available right now. The proof above stands on its own.",
        );
        return;
      }
      setLoaded((state) => {
        const entry = state[key];
        return entry?.status === "ready" ? { ...state, [key]: { status: "ready", proof: { ...entry.proof, explanation } } } : state;
      });
    } catch {
      setExplainError("Couldn't reach the AI. Please try again.");
    } finally {
      setExplaining(null);
    }
  }

  const claim = item ? parseClaim(item.claim) : null;
  const proof = current?.status === "ready" ? current.proof : null;

  return (
    <dialog
      ref={dialog}
      aria-labelledby="proof-title"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === dialog.current) dialog.current.close();
      }}
      className="m-0 ml-auto h-dvh max-h-dvh w-full max-w-2xl border-l border-border bg-card p-0 text-foreground shadow-2xl backdrop:bg-foreground/30 backdrop:backdrop-blur-sm open:animate-in open:slide-in-from-right open:duration-300"
      data-testid="proof-drawer"
    >
      {open && item && (
        <div className="flex h-full flex-col">
          <header className="border-b border-border px-5 pb-4 pt-5 sm:px-6">
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-primary">Show me the code</p>
                <h2 id="proof-title" className="mt-1 font-display text-3xl leading-tight">
                  {claim ? claimLabel(claim) : item.claim} <span className="text-muted-foreground">in</span>{" "}
                  <span className="inline-block max-w-full font-mono text-xl [overflow-wrap:anywhere]">{item.repo}</span>
                </h2>
                {proof && (
                  <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-subtle-foreground">
                    <a href={proof.repoUrl} target="_blank" rel="noreferrer" className="font-mono hover:text-primary">
                      @{proof.username}/{proof.repo}
                    </a>
                    <a href={`${proof.repoUrl}/commit/${proof.commit}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono hover:text-primary" title="The commit these lines were read at">
                      <GitCommitHorizontal aria-hidden="true" className="size-3.5" />
                      {proof.commit.slice(0, 7)}
                    </a>
                    <span>analyzed {new Date(proof.analyzedAt).toLocaleDateString("en-US", { dateStyle: "medium" })}</span>
                  </p>
                )}
              </div>
              <button type="button" onClick={() => dialog.current?.close()} aria-label="Close" className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground">
                <X aria-hidden="true" className="size-5" />
              </button>
            </div>

            {open.items.length > 1 && (
              <div
                role="tablist"
                aria-label={`Proofs for ${open.title}`}
                className="-mx-1 mt-4 flex gap-1.5 overflow-x-auto px-1 pb-1"
                onKeyDown={(event) => {
                  const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
                  if (!step) return;
                  event.preventDefault();
                  select(open.index + step);
                  window.requestAnimationFrame(() => event.currentTarget.querySelector<HTMLElement>('[aria-selected="true"]')?.focus());
                }}
              >
                {open.items.map((entry, index) => (
                  <button
                    key={keyOf(entry)}
                    type="button"
                    role="tab"
                    aria-selected={index === open.index}
                    tabIndex={index === open.index ? 0 : -1}
                    onClick={() => select(index)}
                    className={cn(
                      "shrink-0 rounded-full border px-3 py-1 text-xs transition-colors",
                      index === open.index ? "border-primary bg-primary-soft text-primary" : "border-border text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {itemLabel(entry, open.items)}
                  </button>
                ))}
              </div>
            )}
          </header>

          <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-6" aria-live="polite" aria-busy={current?.status === "loading"}>
            {(!current || current.status === "loading") && (
              <div className="space-y-3" data-testid="proof-loading">
                <Skeleton className="h-5 w-2/3" />
                <Skeleton className="h-48 w-full" />
                <p className="text-xs text-subtle-foreground">Reading the files from GitHub…</p>
              </div>
            )}

            {current?.status === "error" && (
              <p role="alert" className="flex items-start gap-2 rounded-lg border border-danger/30 bg-danger-soft p-3 text-sm text-danger">
                <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                {current.message}
              </p>
            )}

            {proof && !proof.found && (
              <p className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning-soft p-3 text-sm text-warning" data-testid="proof-missing">
                <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                <span>
                  The latest code in {proof.repo} no longer shows this. The repo likely changed after the analysis on{" "}
                  {new Date(proof.analyzedAt).toLocaleDateString("en-US", { dateStyle: "medium" })}; re-analyze to update the report.
                </span>
              </p>
            )}

            {proof?.snippets.map((snippet) => (
              <section key={`${snippet.path}-${snippet.lines[0]?.n ?? 0}`} className="space-y-2">
                <p className="flex items-start gap-2 text-sm">
                  <Lightbulb aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
                  <span data-testid="proof-reason">
                    <InlineCode text={snippet.reason} />
                  </span>
                </p>
                <CodeView snippet={snippet} />
              </section>
            ))}

            {proof?.found && (
              <section className="rounded-xl border border-border bg-muted/40 p-4" data-testid="proof-explanation">
                <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  <Sparkles aria-hidden="true" className="size-3.5 text-primary" />
                  What this code shows
                </p>
                {proof.explanation ? (
                  <>
                    <p className="mt-2 text-sm leading-6" data-testid="proof-explanation-text">
                      <InlineCode text={proof.explanation.text} />
                    </p>
                    <p className="mt-2 text-[11px] text-subtle-foreground">Written by {proof.explanation.source === "gemini" ? "Google Gemini" : "an open model"} and checked: it may only name technologies and numbers that are in this code.</p>
                  </>
                ) : signedIn ? (
                  <div className="mt-2">
                    <button
                      type="button"
                      onClick={explain}
                      disabled={explaining === keyOf(item)}
                      className="inline-flex items-center gap-2 rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground transition-opacity disabled:opacity-60"
                    >
                      {explaining === keyOf(item) ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : <Sparkles aria-hidden="true" className="size-4" />}
                      Explain this code
                    </button>
                    {explainError && <p className="mt-2 text-xs text-warning">{explainError}</p>}
                  </div>
                ) : (
                  <p className="mt-2 text-sm text-muted-foreground">
                    <a href="/api/auth/login" className="font-medium text-primary underline underline-offset-2">
                      Sign in
                    </a>{" "}
                    to get a one-line AI explanation of this code, checked against it.
                  </p>
                )}
              </section>
            )}
          </div>

          <footer className="border-t border-border px-5 py-3 text-[11px] text-subtle-foreground sm:px-6">
            Read from GitHub at the commit shown, with the same rules that scored the profile. <kbd className="ml-1 rounded border border-border px-1 font-mono">esc</kbd> closes
            {open.items.length > 1 && (
              <>
                , <kbd className="rounded border border-border px-1 font-mono">←</kbd> <kbd className="rounded border border-border px-1 font-mono">→</kbd> switch
              </>
            )}
            .
          </footer>
        </div>
      )}
    </dialog>
  );
}

/** Renders `backticked` parts of a sentence as code. */
function InlineCode({ text }: { text: string }) {
  return (
    <>
      {text.split(/(`[^`]+`)/).map((part, index) =>
        part.startsWith("`") && part.endsWith("`") ? (
          <code key={index} className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]">
            {part.slice(1, -1)}
          </code>
        ) : (
          part
        ),
      )}
    </>
  );
}
