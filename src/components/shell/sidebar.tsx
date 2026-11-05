"use client";

import { LayoutGrid, LogOut, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { LayoutGroup, motion } from "motion/react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { CommandPaletteButton } from "@/components/command-palette";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { isActive, navItems, type PageFeature } from "@/lib/features";
import { cn } from "@/lib/utils";
import { FEATURE_ICONS } from "./feature-icons";
import { openLauncher } from "./run-feature";
import type { ShellUser, RecentItem } from "./types";
import { useReducedMotion } from "@/components/motion/use-reduced-motion";

const SPRING = { type: "spring", stiffness: 500, damping: 38 } as const;

function useCollapsed(): [boolean, () => void] {
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => setCollapsed(document.documentElement.dataset.sidebar === "collapsed"), []);
  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    if (next) document.documentElement.dataset.sidebar = "collapsed";
    else delete document.documentElement.dataset.sidebar;
    try {
      localStorage.setItem("sidebar", next ? "collapsed" : "open");
    } catch {
      // Storage can be unavailable; the sidebar still collapses for this page view.
    }
  };
  return [collapsed, toggle];
}

function NavLink({ item, active, collapsed }: { item: PageFeature; active: boolean; collapsed: boolean }) {
  const Icon = FEATURE_ICONS[item.icon];
  const reduced = useReducedMotion();
  return (
    <li className="relative">
      <Link
        href={item.href}
        aria-current={active ? "page" : undefined}
        title={collapsed ? item.label : undefined}
        className={cn(
          "relative flex h-9 items-center gap-3 rounded-lg pl-9 pr-2.5 text-sm transition-colors",
          active ? "font-medium text-foreground" : "text-muted-foreground hover:bg-muted/70 hover:text-foreground",
        )}
      >
        {active && <motion.span layoutId="nav-active" transition={reduced ? { duration: 0 } : SPRING} className="absolute inset-0 -z-10 rounded-lg border border-border bg-muted" />}
        {/* The commit on the branch rail. */}
        <span aria-hidden="true" className="absolute left-[13px] top-1/2 grid size-[11px] -translate-y-1/2 place-items-center">
          <span className={cn("size-[9px] rounded-full border-2 bg-background transition-colors", active ? "border-transparent" : "border-border-strong")} />
          {active && (
            <motion.span
              layoutId="nav-commit"
              transition={reduced ? { duration: 0 } : SPRING}
              className="absolute inset-0 rounded-full bg-primary shadow-[0_0_0_3px_color-mix(in_oklab,var(--primary)_25%,transparent),0_0_12px_var(--primary)]"
            />
          )}
        </span>
        <Icon aria-hidden="true" className={cn("size-4 shrink-0", active && "text-primary")} />
        <span className={cn("truncate", collapsed && "sr-only")}>{item.label}</span>
      </Link>
    </li>
  );
}

function Group({ title, items, pathname, collapsed }: { title: string; items: PageFeature[]; pathname: string; collapsed: boolean }) {
  return (
    <div>
      <p className={cn("mb-1.5 px-2.5 font-mono text-[10px] uppercase tracking-[0.18em] text-subtle-foreground", collapsed && "sr-only")}>{title}</p>
      <ul className="relative space-y-0.5">
        {/* The branch rail behind the commits. */}
        <span aria-hidden="true" className="absolute bottom-3 left-[18px] top-3 w-px bg-gradient-to-b from-border-strong via-border to-transparent" />
        {items.map((item) => (
          <NavLink key={item.id} item={item} active={isActive(item.href, pathname)} collapsed={collapsed} />
        ))}
      </ul>
    </div>
  );
}

/** The signed-in app's left sidebar: every page, recent analyses, the launcher and the account. */
export function Sidebar({ user, recent }: { user: ShellUser; recent: RecentItem[] }) {
  const pathname = usePathname() ?? "/";
  const [collapsed, toggle] = useCollapsed();
  const CollapseIcon = collapsed ? PanelLeftOpen : PanelLeftClose;

  return (
    <aside
      aria-label="Sidebar"
      data-print-hide
      className="fixed inset-y-0 left-0 z-40 hidden w-[var(--sidebar-w)] flex-col border-r border-border bg-background/95 transition-[width] duration-300 ease-[cubic-bezier(.22,1,.36,1)] lg:flex"
    >
      <div className={cn("flex h-16 shrink-0 items-center gap-2 border-b border-border", collapsed ? "justify-center px-2" : "justify-between px-4")}>
        <Logo compact={collapsed} />
        {!collapsed && (
          <button type="button" onClick={toggle} aria-label="Collapse sidebar" className="grid size-8 place-items-center rounded-md text-subtle-foreground hover:bg-muted hover:text-foreground">
            <CollapseIcon aria-hidden="true" className="size-4" />
          </button>
        )}
      </div>

      <div className="thin-scroll flex-1 space-y-6 overflow-y-auto overflow-x-hidden px-3 py-4">
        <CommandPaletteButton wide={!collapsed} compact={collapsed} />
        <LayoutGroup id="sidebar">
          <nav aria-label="Main" className="space-y-6">
            <Group title="Workspace" items={navItems("workspace", true)} pathname={pathname} collapsed={collapsed} />
            <Group title="Explore" items={navItems("explore", true)} pathname={pathname} collapsed={collapsed} />
          </nav>
        </LayoutGroup>

        <button
          type="button"
          onClick={openLauncher}
          title={collapsed ? "All features" : undefined}
          className="group flex h-9 w-full items-center gap-3 rounded-lg border border-dashed border-border-strong px-2.5 text-sm text-muted-foreground transition-colors hover:border-accent hover:bg-accent-soft hover:text-foreground"
        >
          <LayoutGrid aria-hidden="true" className="size-4 shrink-0 transition-transform group-hover:rotate-90" />
          <span className={cn(collapsed && "sr-only")}>All features</span>
        </button>

        {recent.length > 0 && !collapsed && (
          <div>
            <p className="mb-1.5 px-2.5 font-mono text-[10px] uppercase tracking-[0.18em] text-subtle-foreground">Recent</p>
            <ul className="space-y-0.5">
              {recent.map((item) => (
                <li key={item.username}>
                  <Link
                    href={`/dashboard?u=${encodeURIComponent(item.username)}`}
                    className="flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground"
                  >
                    <Image src={item.avatarUrl} alt="" width={20} height={20} className="size-5 rounded-full border border-border" />
                    <span className="min-w-0 flex-1 truncate font-mono text-xs">{item.username}</span>
                    <span className="rounded-full bg-primary-soft px-1.5 font-mono text-[11px] tabular-nums text-primary">{item.score}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className={cn("shrink-0 border-t border-border p-3", collapsed ? "space-y-2" : "")}>
        {collapsed ? (
          <div className="flex flex-col items-center gap-2">
            <button type="button" onClick={toggle} aria-label="Expand sidebar" className="grid size-9 place-items-center rounded-md text-subtle-foreground hover:bg-muted hover:text-foreground">
              <CollapseIcon aria-hidden="true" className="size-4" />
            </button>
            <ThemeToggle />
          </div>
        ) : (
          <div className="flex items-center gap-2.5">
            {user.avatar ? (
              <Image src={user.avatar} alt="" width={32} height={32} className="size-8 rounded-full border border-border" />
            ) : (
              <span aria-hidden="true" className="grid size-8 place-items-center rounded-full bg-muted font-mono text-xs">
                {user.name.slice(0, 1)}
              </span>
            )}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{user.name}</span>
              <span className="block font-mono text-[11px] text-subtle-foreground">signed in</span>
            </span>
            <ThemeToggle />
            <form action="/api/auth/logout" method="post">
              <button type="submit" aria-label="Log out" title="Log out" className="grid size-9 place-items-center rounded-md border border-border text-muted-foreground hover:bg-muted hover:text-foreground">
                <LogOut aria-hidden="true" className="size-4" />
              </button>
            </form>
          </div>
        )}
      </div>
    </aside>
  );
}
