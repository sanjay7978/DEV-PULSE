"use client";

import { ChevronRight, CircleUserRound, Plus } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CommandPaletteButton } from "@/components/command-palette";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { FEATURES, isActive } from "@/lib/features";
import { cn } from "@/lib/utils";
import type { ShellUser } from "./types";

/** "Dashboard", "Roadmaps"… or "@user" on a report: the last crumb of a GitHub-style path. */
function crumb(pathname: string): string | null {
  const report = pathname.match(/^\/report\/([^/]+)(\/story)?/);
  if (report) return report[2] ? `${decodeURIComponent(report[1])} / year in code` : decodeURIComponent(report[1]);
  if (pathname === "/account") return "Account";
  if (pathname === "/remove-report") return "Remove report";
  const page = FEATURES.find((feature) => feature.kind === "page" && feature.href !== "/" && isActive(feature.href, pathname));
  return page?.label ?? null;
}

const SITE_LINKS = [
  { href: "/#features", label: "Features" },
  { href: "/#sample", label: "Sample report" },
  { href: "/trust", label: "Trust" },
];

/** Signed in: a slim bar over the content (breadcrumb, search, new analysis). Signed out: a floating glass bar. */
export function TopBar({ user }: { user: ShellUser | null }) {
  const pathname = usePathname() ?? "/";

  if (user) {
    const current = crumb(pathname);
    const handle = user.name.split(" ")[0]?.toLowerCase() ?? "you";
    return (
      <header data-print-hide className="sticky top-0 z-30 h-16 border-b border-border bg-background/95">
        <div className="flex h-full items-center gap-3 px-4 sm:px-6">
          <Logo compact className="lg:hidden" />
          <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 font-mono text-sm">
            <Link href="/dashboard" className="hidden truncate text-muted-foreground hover:text-accent hover:underline sm:inline">
              {handle}
            </Link>
            {current && (
              <>
                <ChevronRight aria-hidden="true" className="hidden size-3.5 shrink-0 text-subtle-foreground sm:block" />
                <span className="truncate font-semibold text-foreground">{current}</span>
              </>
            )}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            {/* On desktop the sidebar has the search. */}
            <span className="lg:hidden">
              <CommandPaletteButton />
            </span>
            <span className="lg:hidden">
              <ThemeToggle />
            </span>
            <Link href="/account" aria-label="Account" className="grid size-9 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground lg:hidden">
              <CircleUserRound aria-hidden="true" className="size-4" />
            </Link>
            <Button asChild size="sm" className="hidden sm:inline-flex">
              <Link href="/dashboard">
                <Plus aria-hidden="true" className="size-4" />
                New analysis
              </Link>
            </Button>
          </div>
        </div>
      </header>
    );
  }

  return (
    <header data-print-hide className="sticky top-0 z-40 h-16 px-3 pt-2 sm:px-4">
      <div className="glass mx-auto flex h-12 w-full max-w-6xl items-center gap-2 rounded-2xl border border-border pl-3 pr-2 sm:gap-4 sm:pl-4">
        <Logo />
        <nav aria-label="Main" className="ml-2 hidden items-center gap-1 md:flex">
          {SITE_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={cn(
                "rounded-md px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
                link.href === pathname && "text-foreground",
              )}
            >
              {link.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <CommandPaletteButton />
          <ThemeToggle />
          <Button asChild size="sm">
            <a href="/api/auth/login">Sign in</a>
          </Button>
        </div>
      </div>
    </header>
  );
}
