"use client";

import { BadgeCheck, Check, ClipboardCopy, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Style = "flat" | "card";
type Theme = "light" | "dark";

function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (next: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-md border border-border bg-card p-0.5 text-xs">
      {options.map(([id, text]) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={value === id}
          onClick={() => onChange(id)}
          className={cn("flex-1 rounded px-3 py-1.5 font-medium", value === id ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground")}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

/** "Embed badge": a live preview and a Markdown snippet for the developer's own README. */
export function EmbedBadge({ username }: { username: string }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [style, setStyle] = useState<Style>("card");
  const [theme, setTheme] = useState<Theme>("light");
  const [origin, setOrigin] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => setOrigin(window.location.origin), []);

  const user = username.toLowerCase();
  const query = new URLSearchParams({ ...(style === "card" ? { style } : {}), ...(theme === "dark" ? { theme } : {}) }).toString();
  const badgeUrl = `${origin}/api/badge/${user}${query ? `?${query}` : ""}`;
  const markdown = `[![DevPulse score for @${user}](${badgeUrl})](${origin}/report/${user})`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 2_000);
    } catch {
      window.prompt("Copy this Markdown", markdown);
    }
  }

  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => dialogRef.current?.showModal()}>
        <BadgeCheck aria-hidden="true" className="size-4" />
        Embed badge
      </Button>
      <dialog
        ref={dialogRef}
        aria-labelledby="embed-badge-title"
        className="m-auto w-[min(34rem,calc(100vw-2rem))] rounded-xl border border-border bg-card p-0 text-foreground shadow-xl backdrop:bg-black/50"
        onClick={(event) => {
          if (event.target === dialogRef.current) dialogRef.current?.close();
        }}
      >
        <div className="p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 id="embed-badge-title" className="text-lg font-semibold">
                Add this score to a README
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">Paste the Markdown into a GitHub README. The badge updates when the report is re-analyzed.</p>
            </div>
            <Button type="button" variant="ghost" size="sm" aria-label="Close" onClick={() => dialogRef.current?.close()}>
              <X aria-hidden="true" className="size-4" />
            </Button>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3">
            <Segmented label="Badge style" value={style} options={[["card", "Card"], ["flat", "Flat"]]} onChange={setStyle} />
            <Segmented label="Badge theme" value={theme} options={[["light", "Light"], ["dark", "Dark"]]} onChange={setTheme} />
          </div>

          <div className="mt-4 flex min-h-28 items-center justify-center overflow-x-auto rounded-lg border border-border bg-muted p-4">
            {origin && (
              // eslint-disable-next-line @next/next/no-img-element -- the SVG is served by our own route; next/image adds nothing here.
              <img src={badgeUrl} alt={`DevPulse score badge for @${user}`} className="max-w-full" />
            )}
          </div>

          <label htmlFor="embed-badge-markdown" className="mt-4 block text-sm font-medium">
            Markdown
          </label>
          <textarea
            id="embed-badge-markdown"
            readOnly
            value={markdown}
            rows={3}
            onFocus={(event) => event.currentTarget.select()}
            className="mt-2 w-full resize-none rounded-md border border-border bg-background p-3 font-mono text-xs"
          />
          <div className="mt-3 flex justify-end">
            <Button type="button" size="sm" onClick={() => void copy()}>
              {copied ? <Check aria-hidden="true" className="size-4" /> : <ClipboardCopy aria-hidden="true" className="size-4" />}
              {copied ? "Copied" : "Copy Markdown"}
            </Button>
          </div>
        </div>
      </dialog>
    </>
  );
}
