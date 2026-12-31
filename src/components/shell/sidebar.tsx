"use client";

import { LayoutGrid, LogOut, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { LayoutGroup, motion } from "motion/react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { CommandPaletteButton } from "@/components/command-palette";
import { Logo, LogoMark } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { isActive, navItems, type PageFeature } from "@/lib/features";
import { cn } from "@/lib/utils";
import { FEATURE_ICONS } from "./feature-icons";
import { openLauncher } from "./run-feature";
import type { ShellUser, RecentItem } from "./types";
import { useReducedMotion } from "@/components/motion/use-reduced-motion";
import { SPRING } from "@/components/motion/tokens";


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

/** The label that shows next to an icon in the collapsed rail, on hover and on keyboard focus. */
function RailTip({ label }: { label: string }) {
  return (
    <span
      role="presentation"
      className="pointer-events-none absolute left-full top-1/2 z-50 ml-3 -translate-y-1/2 whitespace-nowrap rounded-md border border-border bg-card px-2 py-1 text-xs font-medium text-foreground opacity-0 shadow-float transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
    >
      {label}
    </span>
  );
}

/** Collapsed rail items: one centred 40px square each, so every icon lines up. */
const RAIL_ITEM = "group relative mx-auto grid size-10 place-items-center rounded-lg";

function NavLink({ item, active, collapsed }: { item: PageFeature; active: boolean; collapsed: boolean }) {
  const Icon = FEATURE_ICONS[item.icon];
  const reduced = useReducedMotion();
  const highlight = active && (
    <motion.span layoutId="nav-active" transition={reduced ? { duration: 0 } : SPRING} className="absolute inset-0 -z-10 rounded-lg border border-border bg-muted" />
  );
  if (collapsed) {
    return (
      <li className="relative">
        <Link
          href={item.href}
          aria-current={active ? "page" : undefined}
          aria-label={item.label}
          className={cn(RAIL_ITEM, "transition-colors", active ? "text-primary" : "text-muted-foreground hover:bg-muted/70 hover:text-foreground")}
        >
          {highlight}
          <Icon aria-hidden="true" className="size-[18px]" />
          <RailTip label={item.label} />
        </Link>
      </li>
    );
  }
  return (
    <li className="relative">
      <Link
        href={item.href}
        aria-current={active ? "page" : undefined}
        className={cn(
          "relative flex h-9 items-center gap-3 rounded-lg pl-9 pr-2.5 text-sm transition-colors",
          active ? "font-medium text-foreground" : "text-muted-foreground hover:bg-muted/70 hover:text-foreground",
        )}
      >
        {highlight}
        {/* The commit on the branch rail. */}
        <span aria-hidden="true" className="absolute left-[13px] top-1/2 grid size-[11px] -translate-y-1/2 place-items-center">
          <span className={cn("size-[9px] rounded-full border-2 bg-background transition-colors", active ? "border-transparent" : "border-border-strong")} />
          {active && (
            <motion.span
              layoutId="nav-commit"
              transition={reduced ? { duration: 0 } : SPRING}
              className="absolute inset-0 rounded-full bg-primary shadow-[0_0_0_3px_color-mix(in_oklab,var(--primary)_25%,transparent)]"
            />
          )}
        </span>
        <Icon aria-hidden="true" className={cn("size-4 shrink-0", active && "text-primary")} />
        <span className="truncate">{item.label}</span>
      </Link>
    </li>
  );
}

function Group({ title, items, pathname, collapsed }: { title: string; items: PageFeature[]; pathname: string; collapsed: boolean }) {
  return (
    <div>
      {collapsed ? (
        // A thin divider stands in for the group title; the title stays for screen readers.
        <p className="mx-auto mb-2 h-px w-6 bg-border">
          <span className="sr-only">{title}</span>
        </p>
      ) : (
        <p className="mb-1.5 px-2.5 text-xs font-medium text-subtle-foreground">{title}</p>
      )}
      <ul className={cn("relative", collapsed ? "space-y-1" : "space-y-0.5")}>
        {/* The branch rail behind the commits. */}
        {!collapsed && <span aria-hidden="true" className="absolute bottom-3 left-[18px] top-3 w-px bg-gradient-to-b from-border-strong via-border to-transparent" />}
        {items.map((item) => (
          <NavLink key={item.id} item={item} active={isActive(item.href, pathname)} collapsed={collapsed} />
        ))}
      </ul>
    </div>
  );
}

function Avatar({ user }: { user: ShellUser }) {
  return user.avatar ? (
    <Image src={user.avatar} alt="" width={32} height={32} className="size-8 rounded-full border border-border" />
  ) : (
    <span aria-hidden="true" className="grid size-8 place-items-center rounded-full bg-muted font-mono text-xs">
      {user.name.slice(0, 1)}
    </span>
  );
}

/** The signed-in app's left sidebar: every page, recent analyses, the launcher and the account. Collapsed, it's an icon rail with tooltips. */
export function Sidebar({ user, recent }: { user: ShellUser; recent: RecentItem[] }) {
  const pathname = usePathname() ?? "/";
  const [collapsed, toggle] = useCollapsed();

  return (
    <aside
      aria-label="Sidebar"
      data-print-hide
      className="fixed inset-y-0 left-0 z-40 hidden w-[var(--sidebar-w)] flex-col border-r border-border bg-background/95 transition-[width] duration-300 ease-out-expo lg:flex"
    >
      <div className={cn("flex h-16 shrink-0 items-center gap-2 border-b border-border", collapsed ? "justify-center px-2" : "justify-between px-4")}>
        {collapsed ? (
          // The logo turns into the expand control on hover and focus, like the collapse button it replaces.
          <button type="button" onClick={toggle} aria-label="Expand sidebar" className={cn(RAIL_ITEM, "hover:bg-muted")}>
            <LogoMark className="transition-opacity group-hover:opacity-0 group-focus-visible:opacity-0" />
            <PanelLeftOpen aria-hidden="true" className="absolute size-[18px] text-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
            <RailTip label="Expand sidebar" />
          </button>
        ) : (
          <>
            <Logo />
            <button type="button" onClick={toggle} aria-label="Collapse sidebar" title="Collapse sidebar" className="grid size-8 place-items-center rounded-md text-subtle-foreground hover:bg-muted hover:text-foreground">
              <PanelLeftClose aria-hidden="true" className="size-4" />
            </button>
          </>
        )}
      </div>

      {/* Collapsed, the rail fits without scrolling, and tooltips must be able to spill out to the right. */}
      <div className={cn("flex-1 space-y-5 py-4", collapsed ? "overflow-visible px-2" : "thin-scroll overflow-y-auto overflow-x-hidden px-3")}>
        {collapsed ? (
          <div className="group relative grid place-items-center">
            <CommandPaletteButton compact />
            <RailTip label="Search (⌘K)" />
          </div>
        ) : (
          <CommandPaletteButton wide />
        )}
        <LayoutGroup id="sidebar">
          <nav aria-label="Main" className="space-y-6">
            <Group title="Workspace" items={navItems("workspace", true)} pathname={pathname} collapsed={collapsed} />
            <Group title="Explore" items={navItems("explore", true)} pathname={pathname} collapsed={collapsed} />
          </nav>
        </LayoutGroup>

        {collapsed ? (
          <button type="button" onClick={openLauncher} aria-label="All features" className={cn(RAIL_ITEM, "border border-dashed border-border-strong text-muted-foreground transition-colors hover:border-primary hover:text-foreground")}>
            <LayoutGrid aria-hidden="true" className="size-[18px]" />
            <RailTip label="All features" />
          </button>
        ) : (
          <button
            type="button"
            onClick={openLauncher}
            className="group flex h-9 w-full items-center gap-3 rounded-lg border border-dashed border-border-strong px-2.5 text-sm text-muted-foreground transition-colors hover:border-primary hover:bg-muted hover:text-foreground"
          >
            <LayoutGrid aria-hidden="true" className="size-4 shrink-0" />
            All features
          </button>
        )}

        {recent.length > 0 && !collapsed && (
          <div>
            <p className="mb-1.5 px-2.5 text-xs font-medium text-subtle-foreground">Recent</p>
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

      <div className={cn("shrink-0 border-t border-border", collapsed ? "px-2 py-3" : "p-3")}>
        {collapsed ? (
          <div className="flex flex-col items-center gap-1.5">
            <div className="group relative grid place-items-center">
              <ThemeToggle />
              <RailTip label="Switch theme" />
            </div>
            <form action="/api/auth/logout" method="post">
              <button type="submit" aria-label="Log out" className={cn(RAIL_ITEM, "text-muted-foreground hover:bg-muted hover:text-foreground")}>
                <LogOut aria-hidden="true" className="size-4" />
                <RailTip label="Log out" />
              </button>
            </form>
            <Link href="/account" className="group relative mt-1 grid place-items-center rounded-full" aria-label={`Account, signed in as ${user.name}`}>
              <Avatar user={user} />
              <RailTip label="Account" />
            </Link>
          </div>
        ) : (
          <div className="flex items-center gap-2.5">
            <Link href="/account" aria-label={`Account, signed in as ${user.name}`} className="group flex min-w-0 flex-1 items-center gap-2.5 rounded-md">
              <Avatar user={user} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium group-hover:underline">{user.name}</span>
                <span className="block font-mono text-[11px] text-subtle-foreground">account</span>
              </span>
            </Link>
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
