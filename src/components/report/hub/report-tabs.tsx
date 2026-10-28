"use client";

import { Lock } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { REPORT_TABS, type ReportTabId, tabFromHash, urlForTab } from "@/lib/report-tabs";
import { cn } from "@/lib/utils";

export interface TabPanel {
  id: ReportTabId;
  content: React.ReactNode;
  /** Shown with a lock: the tab needs sign-in. */
  locked?: boolean;
}

/** Fired by the command palette to open a tab without reloading. */
export const OPEN_TAB_EVENT = "devpulse:open-tab";
/** Fired by the constellation (detail: repo name) to scroll the projects grid to that repo. */
export const FOCUS_PROJECT_EVENT = "devpulse:focus-project";

/**
 * The report's sticky tab bar. Every panel stays mounted (hidden when not
 * selected), so typed job descriptions and chats survive switching tabs, and
 * printing shows all of them. With `syncHash`, the tab lives in the URL
 * ("#job-fit") so links open straight to it.
 */
export function ReportTabs({ panels, syncHash }: { panels: TabPanel[]; syncHash: boolean }) {
  const [active, setActive] = useState<ReportTabId>("overview");
  const barRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef(new Map<ReportTabId, HTMLButtonElement>());
  const tabs = REPORT_TABS.filter((tab) => panels.some((panel) => panel.id === tab.id));

  const open = useCallback(
    (tab: ReportTabId, { scroll = true, focus = false }: { scroll?: boolean; focus?: boolean } = {}) => {
      setActive(tab);
      if (syncHash) window.history.replaceState(null, "", urlForTab(window.location.href, tab));
      if (focus) tabRefs.current.get(tab)?.focus();
      const bar = barRef.current;
      // Bring the start of the tab into view if the reader has scrolled past it.
      if (scroll && bar && bar.getBoundingClientRect().top < 0) {
        window.scrollTo({ top: window.scrollY + bar.getBoundingClientRect().top - 64, behavior: "smooth" });
      }
    },
    [syncHash],
  );

  useEffect(() => {
    if (syncHash) {
      const initial = tabFromHash(window.location.hash);
      if (initial) setActive(initial);
    }
    const onOpen = (event: Event) => {
      const tab = tabFromHash(String((event as CustomEvent<unknown>).detail ?? ""));
      if (tab) {
        open(tab, { scroll: false });
        barRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    };
    // In-page links like <a href="#resume"> open their tab.
    const onHash = () => {
      const tab = tabFromHash(window.location.hash);
      if (tab) {
        open(tab, { scroll: false });
        barRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    };
    window.addEventListener(OPEN_TAB_EVENT, onOpen);
    window.addEventListener("hashchange", onHash);
    return () => {
      window.removeEventListener(OPEN_TAB_EVENT, onOpen);
      window.removeEventListener("hashchange", onHash);
    };
  }, [open, syncHash]);

  function onKeyDown(event: React.KeyboardEvent) {
    const index = tabs.findIndex((tab) => tab.id === active);
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (event.key === "Home") open(tabs[0].id, { focus: true });
    else if (event.key === "End") open(tabs[tabs.length - 1].id, { focus: true });
    else if (step) open(tabs[(index + step + tabs.length) % tabs.length].id, { focus: true });
    else return;
    event.preventDefault();
  }

  return (
    <div data-testid="report-tabs">
      <div ref={barRef} className="sticky top-16 z-30 -mx-4 scroll-mt-16 border-b border-border bg-background/85 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/70 sm:mx-0 sm:rounded-lg sm:border sm:px-1.5" data-print-hide>
        <div role="tablist" aria-label="Report sections" onKeyDown={onKeyDown} className="flex gap-1 overflow-x-auto py-1.5 [scrollbar-width:none]">
          {tabs.map((tab) => {
            const selected = tab.id === active;
            const locked = panels.find((panel) => panel.id === tab.id)?.locked;
            return (
              <button
                key={tab.id}
                ref={(element) => {
                  if (element) tabRefs.current.set(tab.id, element);
                }}
                type="button"
                role="tab"
                id={`tab-${tab.id}`}
                aria-selected={selected}
                aria-controls={`panel-${tab.id}`}
                tabIndex={selected ? 0 : -1}
                onClick={() => open(tab.id)}
                className={cn(
                  "relative inline-flex shrink-0 items-center gap-1.5 rounded-md px-3 py-2 text-sm transition-colors",
                  selected ? "bg-card font-medium text-foreground shadow-sm" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {tab.label}
                {locked && <Lock aria-label="Sign in to use" className="size-3 text-subtle-foreground" />}
                {selected && <span aria-hidden="true" className="absolute inset-x-3 -bottom-1.5 h-0.5 rounded-full bg-primary" />}
              </button>
            );
          })}
        </div>
      </div>

      {panels.map((panel) => (
        <div
          key={panel.id}
          role="tabpanel"
          id={`panel-${panel.id}`}
          aria-labelledby={`tab-${panel.id}`}
          hidden={panel.id !== active}
          data-tab-panel={panel.id}
          className={cn("mt-6 space-y-6", panel.id === active && "rise-in")}
        >
          {panel.content}
        </div>
      ))}
    </div>
  );
}
