"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { errorMessage, hireRequest } from "@/lib/hire-client";
import { workspaceResponseSchema } from "@/lib/hire-schemas";
import { WORKSPACE_NAME_MAX, WORKSPACE_NAME_MIN } from "@/lib/workspace-rules";

export function CreateWorkspaceForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const workspace = await hireRequest("/api/workspaces", { method: "POST", body: { name }, schema: workspaceResponseSchema });
      router.push(`/w/${workspace.slug}`);
    } catch (caught) {
      setError(errorMessage(caught));
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <label htmlFor="workspace-name" className="text-sm font-medium">
        Workspace name
      </label>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Input
          id="workspace-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Acme Engineering"
          minLength={WORKSPACE_NAME_MIN}
          maxLength={WORKSPACE_NAME_MAX}
          required
          disabled={pending}
        />
        <Button type="submit" disabled={pending || name.trim().length < WORKSPACE_NAME_MIN}>
          {pending ? "Creating…" : "Create workspace"}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">Usually your company, or one client if you recruit for several.</p>
      {error && <Alert>{error}</Alert>}
    </form>
  );
}
