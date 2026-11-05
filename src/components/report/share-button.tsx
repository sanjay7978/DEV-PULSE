"use client";

import { toast } from "@/components/ui/toast";

/** Copies the report link (keeping the selected role) and toasts. Returns whether the clipboard took it. */
export async function copyShareLink(path: string): Promise<boolean> {
  const shareUrl = new URL(path, window.location.origin);
  // Keep the selected role weighting in the shared link.
  const role = new URLSearchParams(window.location.search).get("role");
  if (role) shareUrl.searchParams.set("role", role);
  const url = shareUrl.toString();
  try {
    await navigator.clipboard.writeText(url);
    toast("Share link copied");
    return true;
  } catch {
    window.prompt("Copy this link", url);
    return false;
  }
}
