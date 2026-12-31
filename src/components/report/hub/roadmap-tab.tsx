"use client";

import { ArrowRight, Route } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { z } from "zod";
import { Card, CardHeader } from "@/components/ui/card";
import { roadmapSummarySchema } from "@/lib/schemas";
import type { RoadmapSummary } from "@/lib/schemas";
import { SignInPrompt } from "./sign-in-prompt";

const listSchema = z.object({ roadmaps: z.array(roadmapSummarySchema) });

/** Roadmap tab: this profile's saved skill-gap roadmaps (signed in). */
export function RoadmapTab({ username, Section, available, viewerSignedIn }: { username: string; Section: "h2" | "h3"; available: boolean; viewerSignedIn: boolean }) {
  const [items, setItems] = useState<RoadmapSummary[] | null>(null);

  useEffect(() => {
    if (!available) return;
    let cancelled = false;
    fetch("/api/roadmaps")
      .then((response) => (response.ok ? response.json() : null))
      .then((data: unknown) => {
        if (cancelled) return;
        const parsed = listSchema.safeParse(data);
        setItems(parsed.success ? parsed.data.roadmaps.filter((item) => item.username.toLowerCase() === username.toLowerCase()) : []);
      })
      .catch(() => {
        if (!cancelled) setItems([]);
      });
    return () => {
      cancelled = true;
    };
  }, [available, username]);

  if (!available) return <SignInPrompt tool="roadmap" username={username} signedIn={viewerSignedIn} />;
  return (
    <Card data-print-hide>
      <CardHeader>
        <Section className="text-base font-semibold tracking-tight">Roadmaps for @{username}</Section>
        <Link href="/roadmap" className="inline-flex items-center gap-1 text-sm text-accent hover:underline">
          All my roadmaps <ArrowRight aria-hidden="true" className="size-3.5" />
        </Link>
      </CardHeader>
      <div className="p-5">
        {items === null ? (
          <p className="text-sm text-muted-foreground">Loading roadmaps…</p>
        ) : items.length === 0 ? (
          <div className="flex items-start gap-3 text-sm text-muted-foreground" data-testid="roadmap-tab-empty">
            <Route aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-subtle-foreground" />
            <p>
              No roadmap for @{username} yet. Paste a job description in{" "}
              <a href="#job-fit" className="text-accent underline underline-offset-4">
                Job fit
              </a>
              , then choose Make a roadmap.
            </p>
          </div>
        ) : (
          <ul className="space-y-2">
            {items.map((item) => (
              <li key={item.id}>
                <Link href={`/roadmap/${item.id}`} className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5 text-sm transition-colors hover:border-border-strong hover:bg-muted/40">
                  <span className="font-medium">{item.title}</span>
                  {item.progress && (
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {item.progress.done} of {item.progress.total} done
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}
