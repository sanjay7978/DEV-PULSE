"use client";

import { Route, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "@/components/ui/toast";
import type { RoadmapSummary } from "@/lib/schemas";

export function RoadmapList({ initial }: { initial: RoadmapSummary[] }) {
  const [items, setItems] = useState(initial);

  async function remove(item: RoadmapSummary) {
    if (!window.confirm(`Delete “${item.title}”?`)) return;
    const response = await fetch(`/api/roadmaps/${item.id}`, { method: "DELETE" });
    if (!response.ok && response.status !== 404) {
      toast("Couldn't delete the roadmap. Please try again.");
      return;
    }
    setItems((current) => current.filter((entry) => entry.id !== item.id));
    toast("Roadmap deleted");
  }

  if (items.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border-strong p-8 text-center" data-testid="roadmaps-empty">
        <Route aria-hidden="true" className="mx-auto size-8 text-subtle-foreground" />
        <p className="mt-3 font-medium">No roadmaps yet</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Open a report&apos;s <span className="font-medium">Job fit</span> tab, match a job, and choose &ldquo;Turn this into a roadmap&rdquo;.
        </p>
      </div>
    );
  }

  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {items.map((item) => {
        const share = item.progress && item.progress.total > 0 ? item.progress.done / item.progress.total : 0;
        return (
          <li key={item.id} className="relative rounded-xl border border-border bg-card p-5 transition-colors hover:border-border-strong" data-testid="roadmap-item">
            <Link href={`/roadmap/${item.id}`} className="font-medium after:absolute after:inset-0 after:content-[''] hover:underline">
              {item.title}
            </Link>
            <p className="mt-1 text-xs text-muted-foreground">
              @{item.username} · {item.source === "three-way" ? "Job, resume and GitHub" : "Job and GitHub"} ·{" "}
              {new Date(item.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
            </p>
            {item.progress ? (
              <div className="mt-4">
                <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={`${item.title} progress`} aria-valuemin={0} aria-valuemax={item.progress.total} aria-valuenow={item.progress.done}>
                  <div className="h-full rounded-full bg-primary" style={{ width: `${Math.round(share * 100)}%` }} />
                </div>
                <p className="mt-1.5 text-xs text-muted-foreground">
                  {item.progress.done} of {item.progress.total} milestones done
                </p>
              </div>
            ) : (
              <p className="mt-4 text-xs text-warning">The report for @{item.username} is gone. Analyze it again to see progress.</p>
            )}
            <button
              type="button"
              onClick={() => remove(item)}
              className="relative z-10 mt-3 inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-danger"
              aria-label={`Delete ${item.title}`}
            >
              <Trash2 aria-hidden="true" className="size-3.5" />
              Delete
            </button>
          </li>
        );
      })}
    </ul>
  );
}
