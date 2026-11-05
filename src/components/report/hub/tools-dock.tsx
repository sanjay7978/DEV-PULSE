"use client";

import { Blend, Flame, GitCompareArrows, WalletCards, LayoutGrid, ListOrdered, type LucideIcon, MessagesSquare, Mic, Milestone, Music, ScanSearch, Sparkles } from "lucide-react";
import { AnimatePresence, motion, type MotionValue, useMotionValue, useSpring, useTransform } from "motion/react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { openLauncher, runReportAction } from "@/components/shell/run-feature";
import type { ReportAction } from "@/lib/features";
import { useReducedMotion } from "@/components/motion/use-reduced-motion";

type DockItem = { id: string; label: string; icon: LucideIcon; tint: string } & ({ action: ReportAction } | { href: string } | { run: () => void });

const BASE = 40;
const PEAK = 58;

function DockButton({ item, mouseX, reduced }: { item: DockItem; mouseX: MotionValue<number>; reduced: boolean }) {
  const ref = useRef<HTMLElement>(null);
  // macOS-dock magnification: items near the cursor grow.
  const distance = useTransform(mouseX, (x) => {
    const rect = ref.current?.getBoundingClientRect();
    return rect ? x - rect.left - rect.width / 2 : Infinity;
  });
  const size = useSpring(
    useTransform(distance, [-140, 0, 140], [BASE, PEAK, BASE]),
    { stiffness: 380, damping: 26, mass: 0.2 },
  );
  const Icon = item.icon;
  const style = reduced ? { width: BASE, height: BASE } : { width: size, height: size };
  const inner = (
    <>
      <Icon aria-hidden="true" className="size-[45%]" style={{ color: item.tint }} />
      <span
        role="presentation"
        className="pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-md border border-border bg-card px-2 py-1 text-xs font-medium text-foreground opacity-0 shadow-lg transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
      >
        {item.label}
      </span>
    </>
  );
  const className =
    "group relative grid aspect-square place-items-center rounded-xl border border-border bg-card/80 shadow-[inset_0_1px_0_rgb(255_255_255/0.06)] transition-colors hover:border-border-strong hover:bg-card";

  if ("href" in item) {
    return (
      <motion.div style={style} className="shrink-0">
        <Link ref={ref as React.Ref<HTMLAnchorElement>} href={item.href} aria-label={item.label} className={`${className} size-full`} data-testid={`dock-${item.id}`}>
          {inner}
        </Link>
      </motion.div>
    );
  }
  return (
    <motion.div style={style} className="shrink-0">
      <button
        ref={ref as React.Ref<HTMLButtonElement>}
        type="button"
        aria-label={item.label}
        onClick={() => ("action" in item ? runReportAction(item.action) : item.run())}
        className={`${className} size-full active:scale-90`}
        data-testid={`dock-${item.id}`}
      >
        {inner}
      </button>
    </motion.div>
  );
}

/**
 * A floating dock at the bottom of a report: every report tool one click
 * away, plus compare / shortlist for this profile. It shows while the report
 * is on screen.
 */
export function ToolsDock({ username, signedIn }: { username: string; signedIn: boolean }) {
  const reduced = useReducedMotion();
  const mouseX = useMotionValue(Infinity);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const report = document.querySelector('[data-testid="report-tabs"]')?.closest("article");
    if (!report || typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { rootMargin: "-30% 0px -10% 0px" });
    observer.observe(report);
    return () => observer.disconnect();
  }, []);

  const items: DockItem[] = [
    { id: "wrapped", label: "Wrapped", icon: Sparkles, tint: "var(--star-3)", action: { type: "wrapped" } },
    { id: "symphony", label: "Code symphony", icon: Music, tint: "var(--star-1)", action: { type: "symphony" } },
    { id: "story", label: "Origin story", icon: Milestone, tint: "var(--contrib-4)", action: { type: "story" } },
    { id: "roast", label: "Roast or toast", icon: Flame, tint: "var(--star-4)", action: { type: "roast" } },
    { id: "card", label: "Developer card", icon: WalletCards, tint: "var(--star-3)", action: { type: "card" } },
    { id: "mock", label: "Mock interview", icon: Mic, tint: "var(--star-4)", action: { type: "mock" } },
    { id: "three-way", label: "Three-way match", icon: Blend, tint: "var(--star-5)", action: { type: "three-way" } },
    { id: "xray", label: "Repo X-ray", icon: ScanSearch, tint: "var(--star-2)", action: { type: "scroll", target: "projects-grid", tab: "projects" } },
    { id: "chat", label: "Ask the profile", icon: MessagesSquare, tint: "var(--star-1)", action: { type: "tab", tab: "chat" } },
    ...(signedIn
      ? ([
          { id: "compare", label: `Compare @${username} with…`, icon: GitCompareArrows, tint: "var(--star-5)", href: `/compare?a=${encodeURIComponent(username)}` },
          { id: "shortlist", label: "Add to a shortlist", icon: ListOrdered, tint: "var(--star-3)", href: `/shortlist?u=${encodeURIComponent(username)}` },
        ] as DockItem[])
      : []),
    { id: "all", label: "All features", icon: LayoutGrid, tint: "var(--foreground)", run: openLauncher },
  ];

  return (
    <AnimatePresence>
      {visible && (
        <motion.nav
          aria-label="Report tools"
          data-print-hide
          data-testid="tools-dock"
          initial={reduced ? false : { y: 90, opacity: 0, x: "-50%" }}
          animate={{ y: 0, opacity: 1, x: "-50%" }}
          exit={reduced ? undefined : { y: 90, opacity: 0, x: "-50%" }}
          transition={{ type: "spring", stiffness: 300, damping: 30 }}
          onMouseMove={(event) => mouseX.set(event.clientX)}
          onMouseLeave={() => mouseX.set(Infinity)}
          className="glass fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] left-1/2 z-30 flex max-w-[calc(100vw-1.5rem)] items-end gap-2 overflow-x-auto rounded-2xl border border-border px-2.5 py-2 [scrollbar-width:none] lg:bottom-5 lg:left-[calc(50%+var(--sidebar-offset,0px))] lg:overflow-visible"
        >
          {items.map((item, index) => (
            <span key={item.id} className="contents">
              {index === items.length - 1 && <span aria-hidden="true" className="mx-0.5 h-8 w-px self-center bg-border" />}
              <DockButton item={item} mouseX={mouseX} reduced={reduced} />
            </span>
          ))}
        </motion.nav>
      )}
    </AnimatePresence>
  );
}
