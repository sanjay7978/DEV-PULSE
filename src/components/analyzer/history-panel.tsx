"use client";

import Image from "next/image";
import { X } from "lucide-react";
import type { HistoryEntry } from "@/lib/schemas";

function relativeTime(iso: string): string {
  const minutes = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? "yesterday" : `${days} days ago`;
}

interface HistoryPanelProps {
  entries: HistoryEntry[];
  disabled: boolean;
  onOpen: (username: string) => void;
  onRemove: (username: string) => void;
}

/** Recent analyses for the signed-in user. Opening one reuses the cache, so it's instant and free. */
export function HistoryPanel({ entries, disabled, onOpen, onRemove }: HistoryPanelProps) {
  if (entries.length === 0) {
    return <p className="text-sm text-muted-foreground">Your analyses will appear here so you can reopen them later.</p>;
  }

  return (
    <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
      {entries.map((entry) => (
        <li key={entry.username} className="group relative">
          <button
            type="button"
            disabled={disabled}
            onClick={() => onOpen(entry.username)}
            className="flex w-full items-center gap-3 rounded-lg border border-border bg-card p-3 pr-9 text-left transition-colors hover:border-border-strong hover:bg-muted disabled:opacity-60"
          >
            <Image src={entry.avatarUrl} alt="" width={36} height={36} className="size-9 shrink-0 rounded-md border border-border bg-muted" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{entry.displayName}</span>
              <span className="block truncate font-mono text-xs text-subtle-foreground">
                @{entry.username} · {relativeTime(entry.lastAnalyzedAt)}
              </span>
            </span>
            <span className="font-mono text-lg tabular-nums">{entry.score}</span>
          </button>
          <button
            type="button"
            onClick={() => onRemove(entry.username)}
            aria-label={`Remove ${entry.username} from history`}
            className="absolute right-1.5 top-1.5 grid size-6 place-items-center rounded text-subtle-foreground opacity-60 hover:bg-muted hover:text-foreground hover:opacity-100 focus-visible:opacity-100"
          >
            <X aria-hidden="true" className="size-3.5" />
          </button>
        </li>
      ))}
    </ul>
  );
}
