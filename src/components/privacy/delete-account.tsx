"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

/** Two clicks, both explicit: the first only says what goes. */
export function DeleteAccount() {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function remove() {
    setBusy(true);
    setError(false);
    const response = await fetch("/api/account", { method: "DELETE" }).catch(() => null);
    // Signed out already counts as done. A full load drops every signed-in view from memory.
    if (response && (response.ok || response.status === 401)) return window.location.assign("/");
    setBusy(false);
    setError(true);
  }

  if (!confirming) {
    return (
      <Button type="button" variant="outline" className="text-danger" onClick={() => setConfirming(true)}>
        Delete my account
      </Button>
    );
  }
  return (
    <div>
      <p className="text-sm font-medium">This can&apos;t be undone. Delete your account now?</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button type="button" variant="outline" className="text-danger" disabled={busy} onClick={() => void remove()}>
          {busy ? "Deleting…" : "Yes, delete everything"}
        </Button>
        <Button type="button" variant="ghost" disabled={busy} onClick={() => setConfirming(false)}>
          Keep my account
        </Button>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm text-danger">
          The account couldn&apos;t be deleted. Please try again.
        </p>
      )}
    </div>
  );
}
