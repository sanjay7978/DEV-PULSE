"use client";

import { FileText, House, LayoutDashboard, LayoutGrid, Search, ShieldCheck } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { OPEN_PALETTE_EVENT } from "@/components/command-palette";
import { isActive } from "@/lib/features";
import { cn } from "@/lib/utils";
import { openLauncher } from "./run-feature";
import { useReducedMotion } from "@/components/motion/use-reduced-motion";

type Item = { label: string; icon: typeof House } & ({ href: string } | { onClick: () => void });

/** Phones: a bottom tab bar, so every feature is a thumb away (the sidebar is desktop only). */
export function MobileNav({ signedIn }: { signedIn: boolean }) {
  const pathname = usePathname() ?? "/";
  const reduced = useReducedMotion();
  const items: Item[] = [
    { label: "Home", icon: House, href: "/" },
    signedIn ? { label: "Dashboard", icon: LayoutDashboard, href: "/dashboard" } : { label: "Sample", icon: FileText, href: "/#sample" },
    { label: "Search", icon: Search, onClick: () => window.dispatchEvent(new Event(OPEN_PALETTE_EVENT)) },
    { label: "Features", icon: LayoutGrid, onClick: openLauncher },
    { label: "Trust", icon: ShieldCheck, href: "/trust" },
  ];

  return (
    <nav aria-label="Mobile" data-print-hide className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] lg:hidden">
      <ul className="mx-auto flex h-16 max-w-md items-stretch justify-around px-2">
        {items.map((item) => {
          const active = "href" in item && !item.href.includes("#") && isActive(item.href, pathname);
          const Icon = item.icon;
          const inner = (
            <>
              {active && (
                <motion.span
                  layoutId="mobile-active"
                  transition={reduced ? { duration: 0 } : { type: "spring", stiffness: 500, damping: 36 }}
                  className="absolute inset-x-3 top-0 h-0.5 rounded-full bg-primary shadow-[0_0_12px_var(--primary)]"
                />
              )}
              <Icon aria-hidden="true" className={cn("size-5", active && "text-primary")} />
              <span className="text-[10px] font-medium">{item.label}</span>
            </>
          );
          const className = cn("relative flex flex-1 flex-col items-center justify-center gap-1 transition-colors active:scale-95", active ? "text-foreground" : "text-muted-foreground");
          return (
            <li key={item.label} className="flex flex-1">
              {"href" in item ? (
                <Link href={item.href} className={className} aria-current={active ? "page" : undefined}>
                  {inner}
                </Link>
              ) : (
                <button type="button" onClick={item.onClick} className={className}>
                  {inner}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
