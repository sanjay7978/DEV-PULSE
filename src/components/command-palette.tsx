"use client";

import { ArrowRight, Blend, WalletCards, Command as CommandIcon, FileText, Flame, LayoutGrid, LayoutPanelTop, Mic, MessageSquareCode, Milestone, Moon, Music, Search, Sparkles, UserSearch, Wrench, History, BriefcaseBusiness } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { OPEN_TAB_EVENT } from "@/components/report/hub/report-tabs";
import { startNavigation } from "@/components/shell/navigation-progress";
import { OPEN_LAUNCHER_EVENT } from "@/lib/features";
import { OPEN_THREE_WAY_EVENT } from "@/lib/report-tabs";
import { type Command, paletteCommands } from "@/lib/command-palette";
import { cn } from "@/lib/utils";
import { openCard } from "@/lib/dev-card";
import { openWrapped } from "@/lib/wrapped";
import { openSymphony } from "@/lib/symphony";
import { openMockInterview, openViva } from "@/components/interview/mock-interview";

import { openRoast } from "@/lib/roast";
import { runReportAction } from "@/components/shell/run-feature";
import { openRecruiterLink } from "@/components/brief/recruiter-links";

export const OPEN_PALETTE_EVENT = "devpulse:open-palette";

const ICONS: Record<Command["kind"], typeof Search> = { go: FileText, tab: LayoutPanelTop, analyze: UserSearch, theme: Moon, wrapped: Sparkles, symphony: Music, story: Milestone, roast: Flame, card: WalletCards, mock: Mic, viva: MessageSquareCode, "three-way": Blend, fix: Wrench, timeline: History, recruiter: BriefcaseBusiness, features: LayoutGrid };

function toggleTheme() {
  const next = !document.documentElement.classList.contains("dark");
  document.documentElement.classList.toggle("dark", next);
  try {
    localStorage.setItem("theme", next ? "dark" : "light");
  } catch {
    // Storage can be unavailable; the theme still changes for this page view.
  }
}

/** ⌘K / Ctrl+K: jump to a page or report tab, analyze a username, or switch theme. */
export function CommandPalette() {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const [onReport, setOnReport] = useState(false);
  const [wrapped, setWrapped] = useState(false);
  const [symphony, setSymphony] = useState(false);
  const [story, setStory] = useState<string | null>(null);
  const [roast, setRoast] = useState(false);
  const [card, setCard] = useState(false);
  const [mock, setMock] = useState(false);
  const [viva, setViva] = useState(false);
  const [threeWay, setThreeWay] = useState(false);
  const [fix, setFix] = useState(false);
  const [timeline, setTimeline] = useState(false);
  const [recruiter, setRecruiter] = useState(false);
  const commands = useMemo(
    () => paletteCommands(query, { onReport, wrapped, symphony, story, roast, card, mock, viva, threeWay, fix, timeline, recruiter }),
    [query, onReport, wrapped, symphony, story, roast, card, mock, viva, threeWay, fix, timeline, recruiter],
  );

  useEffect(() => {
    const open = () => {
      setOnReport(Boolean(document.querySelector('[data-testid="report-tabs"]')));
      setWrapped(Boolean(document.querySelector('[data-testid="wrapped"]')));
      setSymphony(Boolean(document.querySelector('[data-testid="symphony-player"]')));
      setStory(document.querySelector<HTMLElement>("[data-story-url]")?.dataset.storyUrl ?? null);
      setRoast(Boolean(document.querySelector('[data-testid="roast-dialog"]')));
      setCard(Boolean(document.querySelector('[data-testid="card-reveal"]')));
      setMock(Boolean(document.querySelector('[data-testid="mock-interview"]')));
      setViva(Boolean(document.querySelector('[data-testid="viva-dialog"]')));
      setThreeWay(Boolean(document.querySelector("[data-three-way]")));
      setFix(Boolean(document.querySelector('[data-testid="fix-plan"]')));
      setTimeline(Boolean(document.querySelector('[data-testid="score-timeline-section"]')));
      setRecruiter(Boolean(document.querySelector('[data-testid="recruiter-link-dialog"]')));
      setQuery("");
      setIndex(0);
      if (!dialog.current?.open) dialog.current?.showModal();
      requestAnimationFrame(() => input.current?.focus());
    };
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (dialog.current?.open) dialog.current.close();
        else open();
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_PALETTE_EVENT, open);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_PALETTE_EVENT, open);
    };
  }, []);

  function run(command: Command | undefined) {
    if (!command) return;
    dialog.current?.close();
    switch (command.kind) {
      case "go":
        startNavigation();
        router.push(command.href);
        break;
      case "tab":
        window.dispatchEvent(new CustomEvent(OPEN_TAB_EVENT, { detail: command.tab }));
        break;
      case "analyze":
        // The public report works signed in or out, and offers to analyze when there's no report yet.
        startNavigation();
        router.push(`/report/${encodeURIComponent(command.username.toLowerCase())}`);
        break;
      case "theme":
        toggleTheme();
        break;
      case "wrapped":
        openWrapped();
        break;
      case "symphony":
        openSymphony();
        break;
      case "story":
        startNavigation();
        router.push(command.href);
        break;
      case "roast":
        openRoast();
        break;
      case "card":
        openCard();
        break;
      case "mock":
        openMockInterview();
        break;
      case "viva":
        openViva();
        break;
      case "three-way":
        window.dispatchEvent(new CustomEvent(OPEN_TAB_EVENT, { detail: "job-fit" }));
        window.dispatchEvent(new Event(OPEN_THREE_WAY_EVENT));
        break;
      case "fix":
        runReportAction({ type: "scroll", target: "fix-plan-section", tab: "overview" });
        break;
      case "timeline":
        runReportAction({ type: "scroll", target: "score-timeline-section", tab: "overview" });
        break;
      case "recruiter":
        openRecruiterLink();
        break;
      case "features":
        window.dispatchEvent(new Event(OPEN_LAUNCHER_EVENT));
        break;
    }
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === "ArrowDown") setIndex((current) => Math.min(commands.length - 1, current + 1));
    else if (event.key === "ArrowUp") setIndex((current) => Math.max(0, current - 1));
    else if (event.key === "Enter") run(commands[index]);
    else return;
    event.preventDefault();
  }

  return (
    <dialog
      ref={dialog}
      aria-label="Command palette"
      className="glass-blur m-0 mx-auto mt-[12vh] w-[min(38rem,calc(100vw-2rem))] rounded-2xl border border-border p-0 text-foreground shadow-2xl backdrop:bg-black/50 backdrop:backdrop-blur-sm open:animate-in open:fade-in-0 open:zoom-in-95 open:slide-in-from-top-2"
      onClick={(event) => {
        if (event.target === dialog.current) dialog.current.close();
      }}
      data-print-hide
    >
      <div className="flex items-center gap-3 border-b border-border px-4">
        <Search aria-hidden="true" className="size-4 text-muted-foreground" />
        <input
          ref={input}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setIndex(0);
          }}
          onKeyDown={onKeyDown}
          placeholder="Type a GitHub username, a page, or a tab…"
          aria-label="Search commands"
          aria-controls="palette-results"
          aria-activedescendant={commands[index] ? `palette-${commands[index].id}` : undefined}
          className="h-14 flex-1 bg-transparent text-sm placeholder:text-subtle-foreground"
          // The palette itself marks focus; the global focus ring would box the input.
          style={{ outline: "none" }}
          autoComplete="off"
          spellCheck={false}
        />
        <kbd className="rounded border border-border px-1.5 py-0.5 font-mono text-[10px] text-subtle-foreground">esc</kbd>
      </div>
      <ul id="palette-results" role="listbox" aria-label="Commands" className="max-h-80 overflow-y-auto p-2">
        {commands.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted-foreground">Nothing matches. Try a GitHub username.</li>}
        {commands.map((command, position) => {
          const Icon = ICONS[command.kind];
          return (
            <li
              key={command.id}
              id={`palette-${command.id}`}
              role="option"
              aria-selected={position === index}
              onMouseEnter={() => setIndex(position)}
              onClick={() => run(command)}
              className={cn("relative flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors", position === index && "bg-accent-soft text-foreground shadow-[inset_2px_0_0_var(--accent)]")}
            >
              <Icon aria-hidden="true" className="size-4 text-muted-foreground" />
              <span className="flex-1">{command.label}</span>
              <span className="text-xs text-subtle-foreground">{command.hint}</span>
              {position === index && <ArrowRight aria-hidden="true" className="size-3.5 text-primary" />}
            </li>
          );
        })}
      </ul>
      <p className="flex items-center gap-1.5 border-t border-border px-4 py-2 text-[11px] text-subtle-foreground">
        <CommandIcon aria-hidden="true" className="size-3" />K anywhere to open · ↑↓ to move · Enter to run
      </p>
    </dialog>
  );
}

/** The search button: opens the palette (and shows the shortcut). `wide` fills the sidebar. */
export function CommandPaletteButton({ wide = false, compact = false }: { wide?: boolean; compact?: boolean }) {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(OPEN_PALETTE_EVENT))}
      className={cn(
        "group inline-flex h-9 items-center gap-2 rounded-lg border border-border bg-background/40 text-sm text-muted-foreground transition-all hover:border-border-strong hover:bg-muted hover:text-foreground",
        wide ? "w-full px-3" : compact ? "size-10 justify-center" : "px-2.5 sm:px-3",
      )}
      aria-label="Open command palette"
      title="Search (⌘K)"
    >
      <Search aria-hidden="true" className="size-4 shrink-0" />
      {!compact && <span className={cn(wide ? "flex-1 text-left" : "hidden sm:inline")}>{wide ? "Search or jump to…" : "Search"}</span>}
      {!compact && <kbd className="hidden rounded border border-border bg-card px-1.5 font-mono text-[10px] sm:inline">⌘K</kbd>}
    </button>
  );
}
