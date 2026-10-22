"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { errorMessage, hireRequest } from "@/lib/hire-client";
import { acceptInviteResponseSchema } from "@/lib/hire-schemas";

export function JoinWorkspaceButton({ token, workspaceName }: { token: string; workspaceName: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function join() {
    setPending(true);
    setError(null);
    try {
      const { slug } = await hireRequest("/api/invites/accept", { method: "POST", body: { token }, schema: acceptInviteResponseSchema });
      router.push(`/w/${slug}`);
    } catch (caught) {
      setError(errorMessage(caught));
      setPending(false);
    }
  }

  return (
    <div className="space-y-3">
      <Button onClick={join} disabled={pending} className="w-full">
        {pending ? "Joining…" : `Join ${workspaceName}`}
      </Button>
      {error && <Alert>{error}</Alert>}
    </div>
  );
}
