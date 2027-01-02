"use client";

import { Download, Play, Share2 } from "lucide-react";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { openWrapped } from "@/lib/wrapped";

/** 44px to tap on a phone. */
const TAP = "max-md:h-11";

/** What to do with the finished year: share it, keep it, watch it again, or make one. */
export function StoryActions({ name, archetype, username, cardUrl, shareUrl }: { name: string; archetype: string; username: string; cardUrl: string; shareUrl: string }) {
  async function share() {
    const url = new URL(shareUrl, window.location.origin).toString();
    if (navigator.share) {
      // Rejects when the reader closes the share sheet.
      await navigator.share({ title: `${name}'s year in code`, text: `${name}'s year in code: ${archetype}`, url }).catch(() => undefined);
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      toast("Link copied");
    } catch {
      toast("Couldn't copy the link");
    }
  }
  const outline = cn(buttonVariants({ variant: "outline" }), TAP);
  return (
    <div className="flex flex-wrap justify-center gap-2 md:justify-start" data-print-hide>
      <Button onClick={share} className={TAP}>
        <Share2 aria-hidden="true" className="size-4" />
        Share
      </Button>
      <a href={cardUrl} download={`devpulse-year-${username}.png`} className={outline}>
        <Download aria-hidden="true" className="size-4" />
        Download
      </a>
      <button type="button" onClick={openWrapped} className={outline}>
        <Play aria-hidden="true" className="size-4" />
        Replay
      </button>
      {/* The landing page's username input, which takes the focus. */}
      <Link href="/#try-username" className={outline}>
        Make yours
      </Link>
    </div>
  );
}
