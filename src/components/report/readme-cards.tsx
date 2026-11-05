"use client";

import { Check, ClipboardCopy, LayoutTemplate, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

/** Opens the README cards dialog mounted on this page. */
export const OPEN_README_CARDS_EVENT = "devpulse:open-readme-cards";
export const openReadmeCards = () => window.dispatchEvent(new Event(OPEN_README_CARDS_EVENT));

type Theme = "auto" | "dark" | "light";

interface Item {
  id: string;
  title: string;
  hint: string;
  /** The image URL for a theme (README cards); fixed images ignore it. */
  src: (theme: "dark" | "light") => string;
  themed: boolean;
  width?: number;
}

function Segmented({ value, onChange }: { value: Theme; onChange: (next: Theme) => void }) {
  const options: Array<[Theme, string]> = [
    ["auto", "Auto"],
    ["dark", "Dark"],
    ["light", "Light"],
  ];
  return (
    <div role="radiogroup" aria-label="Card theme" className="flex rounded-md border border-border bg-card p-0.5 text-xs">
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

/**
 * "README cards": animated SVG cards for the developer's GitHub profile
 * README, with live previews and copy-ready Markdown. "Auto" uses GitHub's
 * <picture> + prefers-color-scheme, so the card follows the reader's theme.
 */
export function ReadmeCards({ username }: { username: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [theme, setTheme] = useState<Theme>("auto");
  const [origin, setOrigin] = useState("");
  const [copied, setCopied] = useState<string | null>(null);
  // Previews load only while the dialog is open, so a report view doesn't fetch six images nobody sees.
  const [open, setOpen] = useState(false);

  useEffect(() => setOrigin(window.location.origin), []);
  useEffect(() => {
    const show = () => {
      setOpen(true);
      dialog.current?.showModal();
    };
    window.addEventListener(OPEN_README_CARDS_EVENT, show);
    return () => window.removeEventListener(OPEN_README_CARDS_EVENT, show);
  }, []);

  const user = username.toLowerCase();
  const report = `${origin}/report/${user}`;
  const items: Item[] = [
    { id: "stats", title: "Stats", hint: "Score, rarity, level and the numbers behind them.", themed: true, src: (t) => `${origin}/api/readme/${user}/stats.svg?theme=${t}` },
    { id: "streak", title: "Streak", hint: "Longest and current streak, and the real calendar.", themed: true, src: (t) => `${origin}/api/readme/${user}/streak.svg?theme=${t}` },
    { id: "skills", title: "Skills", hint: "Technologies proven in code, and languages.", themed: true, src: (t) => `${origin}/api/readme/${user}/skills.svg?theme=${t}` },
    { id: "badges", title: "Achievements", hint: "Your six best badges.", themed: true, src: (t) => `${origin}/api/readme/${user}/badges.svg?theme=${t}` },
    { id: "card", title: "Developer card", hint: "The holographic card, as an image.", themed: false, src: () => `${origin}/api/card/${user}`, width: 300 },
    { id: "badge", title: "Score badge", hint: "A small pill for any README.", themed: true, src: (t) => `${origin}/api/badge/${user}${t === "dark" ? "?theme=dark" : ""}` },
  ];

  function snippet(item: Item): string {
    const alt = `DevPulse ${item.title.toLowerCase()} for @${user}`;
    const size = item.width ? ` width="${item.width}"` : "";
    if (!item.themed) return `<a href="${report}"><img src="${item.src("dark")}" alt="${alt}"${size} /></a>`;
    if (theme !== "auto") return `[![${alt}](${item.src(theme)})](${report})`;
    return `<a href="${report}">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="${item.src("dark")}" />
    <img src="${item.src("light")}" alt="${alt}"${size} />
  </picture>
</a>`;
  }

  async function copy(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      window.prompt("Copy this Markdown", text);
      return;
    }
    setCopied(id);
    toast("Copied: paste it into your profile README");
    window.setTimeout(() => setCopied((current) => (current === id ? null : current)), 2_000);
  }

  const all = ["## My DevPulse", "", ...["stats", "streak", "skills", "badges"].map((id) => snippet(items.find((item) => item.id === id)!)), "", `<sub>Built from my public code by [DevPulse](${report}): every number links to the repos behind it.</sub>`].join("\n");
  const preview = theme === "light" ? "light" : "dark";

  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={openReadmeCards} data-testid="readme-cards-button">
        <LayoutTemplate aria-hidden="true" className="size-4" />
        README cards
      </Button>
      <dialog
        ref={dialog}
        aria-labelledby="readme-cards-title"
        onClose={() => setOpen(false)}
        className="glass-blur m-0 mx-auto mt-[5vh] max-h-[90vh] w-[min(64rem,calc(100vw-1.5rem))] overflow-y-auto rounded-2xl border border-border p-0 text-foreground shadow-2xl backdrop:bg-black/55"
        onClick={(event) => {
          if (event.target === dialog.current) dialog.current?.close();
        }}
        data-testid="readme-cards"
        data-print-hide
      >
        <div className="sticky top-0 z-10 flex flex-wrap items-start justify-between gap-4 border-b border-border bg-card/95 px-5 py-4">
          <div>
            <h2 id="readme-cards-title" className="text-lg font-semibold">
              Show it on your GitHub profile
            </h2>
            <p className="mt-1 max-w-xl text-sm text-muted-foreground">
              Paste these into the README of your <span className="font-mono">{username}/{username}</span> repository. They update whenever the report is re-analyzed, and
              each one links back to your report.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-52">
              <Segmented value={theme} onChange={setTheme} />
            </div>
            <Button type="button" size="sm" onClick={() => void copy("all", all)} data-testid="readme-copy-all">
              {copied === "all" ? <Check aria-hidden="true" className="size-4" /> : <ClipboardCopy aria-hidden="true" className="size-4" />}
              Copy all
            </Button>
            <Button type="button" variant="ghost" size="sm" aria-label="Close" onClick={() => dialog.current?.close()}>
              <X aria-hidden="true" className="size-4" />
            </Button>
          </div>
        </div>
        <ul className="grid gap-4 p-5 md:grid-cols-2">
          {items.map((item) => (
            <li key={item.id} className="flex flex-col overflow-hidden rounded-xl border border-border bg-card" data-testid="readme-card" data-card={item.id}>
              <div className={cn("flex min-h-52 items-center justify-center p-4", preview === "dark" ? "bg-[#010409]" : "bg-[#f6f8fa]")}>
                {origin && open && (
                  // eslint-disable-next-line @next/next/no-img-element -- our own SVG/PNG routes; next/image adds nothing here.
                  <img src={item.src(preview)} alt={`${item.title} preview`} className="max-h-60 max-w-full" style={item.width ? { width: item.width / 1.4 } : undefined} />
                )}
              </div>
              <div className="flex items-center gap-3 border-t border-border px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">{item.title}</p>
                  <p className="text-xs text-muted-foreground">{item.hint}</p>
                </div>
                <Button type="button" variant="outline" size="sm" onClick={() => void copy(item.id, snippet(item))} aria-label={`Copy the ${item.title} Markdown`}>
                  {copied === item.id ? <Check aria-hidden="true" className="size-4" /> : <ClipboardCopy aria-hidden="true" className="size-4" />}
                  {copied === item.id ? "Copied" : "Copy"}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </dialog>
    </>
  );
}
