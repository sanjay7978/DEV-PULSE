"use client";

import { Check, Copy, ExternalLink } from "lucide-react";
import { useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { apiErrorSchema, type RemovalResponse, removalResponseSchema } from "@/lib/schemas";

async function send(username: string, step: "code" | "verify"): Promise<RemovalResponse> {
  const response = await fetch("/api/report-removal", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username, step }) });
  const json: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error(apiErrorSchema.safeParse(json).data?.error.message ?? "Something went wrong. Please try again.");
  return removalResponseSchema.parse(json);
}

/** Two steps: get a code, put it on GitHub, and let DevPulse look for it there. The same flow undoes a removal. */
export function RemoveReport({ initialUsername }: { initialUsername: string }) {
  const [username, setUsername] = useState(initialUsername);
  const [state, setState] = useState<{ username: string; removed: boolean; code: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  async function run(target: string, step: "code" | "verify") {
    setBusy(true);
    setError(null);
    try {
      setState({ username: target, ...(await send(target, step)) });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="max-w-2xl p-6 sm:p-8">
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          setCopied(false);
          void run(username.trim().replace(/^@/, ""), "code");
        }}
      >
        <label className="min-w-0 flex-1 basis-56 text-sm font-medium">
          Your GitHub username
          <Input
            className="mt-2"
            value={username}
            onChange={(event) => {
              setUsername(event.target.value);
              setState(null);
              setError(null);
            }}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            required
          />
        </label>
        <Button type="submit" variant={state ? "outline" : "default"} disabled={busy || !username.trim()}>
          Get my code
        </Button>
      </form>

      {state?.code && (
        <div className="mt-6 border-t border-border pt-6 text-sm" data-testid="removal-code">
          {state.removed && <p className="mb-4 text-muted-foreground">@{state.username} is already removed. To allow reports again, use this code.</p>}
          <p>
            Put this code in your GitHub bio, or in a new public gist. It shows that the account is yours. It works until the end of tomorrow (UTC), and you can delete it right after.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <code className="break-all rounded-md border border-border bg-muted px-3 py-2 font-mono text-xs">{state.code}</code>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => void navigator.clipboard?.writeText(state.code ?? "").then(() => setCopied(true))}
            >
              {copied ? <Check aria-hidden="true" className="size-3.5 text-primary" /> : <Copy aria-hidden="true" className="size-3.5" />}
              {copied ? "Copied" : "Copy code"}
            </Button>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <a className={buttonVariants({ variant: "outline", size: "sm" })} href="https://github.com/settings/profile" target="_blank" rel="noreferrer">
              Edit my bio <ExternalLink aria-hidden="true" className="size-3.5" />
            </a>
            <a className={buttonVariants({ variant: "outline", size: "sm" })} href="https://gist.github.com" target="_blank" rel="noreferrer">
              New gist <ExternalLink aria-hidden="true" className="size-3.5" />
            </a>
          </div>
          <Button type="button" className="mt-6" disabled={busy} onClick={() => void run(state.username, "verify")}>
            {busy ? "Checking GitHub…" : state.removed ? "Check and allow reports" : "Check and remove my report"}
          </Button>
        </div>
      )}

      <div role="status" className="text-sm">
        {state && !state.code && (
          <p className="mt-6 border-t border-border pt-6" data-testid="removal-done">
            {state.removed
              ? `Done. Everything stored about @${state.username} is deleted, and no one can create a new report. You can delete the code from GitHub.`
              : `Done. @${state.username} can be analyzed again. Nothing that was deleted comes back.`}
          </p>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-4 text-sm text-danger">
          {error}
        </p>
      )}
    </Card>
  );
}
