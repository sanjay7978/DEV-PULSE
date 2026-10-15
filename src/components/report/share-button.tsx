"use client";

import { Check, Link2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";

export function ShareButton({ path }: { path: string }) {
  const [copied, setCopied] = useState(false);

  async function share() {
    const url = new URL(path, window.location.origin).toString();
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2_000);
    } catch {
      window.prompt("Copy this link", url);
    }
  }

  return (
    <Button type="button" variant="outline" size="sm" onClick={share}>
      {copied ? <Check aria-hidden="true" className="size-4 text-primary" /> : <Link2 aria-hidden="true" className="size-4" />}
      {copied ? "Link copied" : "Copy share link"}
      <span className="sr-only" aria-live="polite">
        {copied ? "Share link copied to clipboard" : ""}
      </span>
    </Button>
  );
}
