"use client";

import { Blend, GitCompareArrows, LayoutGrid, ListOrdered, type LucideIcon, MessageSquareCode, MessagesSquare, Mic, ScanSearch } from "lucide-react";
import { AnimatePresence, motion, type MotionValue, useMotionValue, useSpring, useTransform } from "motion/react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { openLauncher, runReportAction } from "@/components/shell/run-feature";
import type { ReportAction } from "@/lib/features";
import { useReducedMotion } from "@/components/motion/use-reduced-motion";
import { SPRING_MAGNIFY, SPRING_SOFT } from "@/components/motion/tokens";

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
    SPRING_MAGNIFY,
  );
  const Icon = item.icon;
  const style = reduced ? { width: BASE, height: BASE } : { width: size, height: size };
  const inner = (
    <>
      <Icon aria-hidden="true" className="size-[45%] text-muted-foreground transition-colors group-hover:text-[var(--tint)] group-focus-visible:text-[var(--tint)]" style={{ "--tint": item.tint } as React.CSSProperties} />
      <span
        role="presentation"
        className="pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-md border border-border bg-card px-2 py-1 text-xs font-medium text-foreground opacity-0 shadow-float transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
      >
        {item.label}
      </span>
    </>
  );
  const className =
    "group relative grid aspect-square place-items-center rounded-lg border border-transparent transition-colors hover:border-border hover:bg-muted";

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
 * A dock that floats at the bottom of the screen while the tabs are being
 * read, then settles into its own row under them, so it never covers the
 * disclaimer at the end of a report: the analysis tools (X-ray, mock
 * interview, three-way match, chat, compare, shortlist) one click away. The
 * playful extras live in the Experiences strip under the hero, not here, so
 * nothing appears twice. Icons stay neutral until hovered. It shows while the
 * report is on screen.
 */
export function ToolsDock({ username, signedIn }: { username: string; signedIn: boolean }) {
  const reduced = useReducedMotion();
  const mouseX = useMotionValue(Infinity);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    // Show once the tabs are in view, so the dock never covers the hero or the Experiences strip.
    const report = document.querySelector('[data-testid="report-tabs"]');
    if (!report || typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    // Stay once the tabs have scrolled past: by then the dock rests in its own row.
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting || entry.boundingClientRect.top < 0), { rootMargin: "0px 0px -35% 0px" });
    observer.observe(report);
    return () => observer.disconnect();
  }, []);

  const items: DockItem[] = [
    { id: "viva", label: "AI Viva", icon: MessageSquareCode, tint: "var(--star-1)", action: { type: "viva" } },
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
    { id: "all", label: "All features", icon: LayoutGrid, tint: "var(--primary)", run: openLauncher },
  ];

  return (
    <div
      data-print-hide
      className="pointer-events-none sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-30 mt-6 flex h-14 items-end justify-center lg:bottom-5"
    >
      <AnimatePresence>
        {visible && (
          <motion.nav
            aria-label="Report tools"
            data-testid="tools-dock"
            initial={reduced ? false : { y: 90, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={reduced ? undefined : { y: 90, opacity: 0 }}
            transition={SPRING_SOFT}
            onMouseMove={(event) => mouseX.set(event.clientX)}
            onMouseLeave={() => mouseX.set(Infinity)}
            className="glass pointer-events-auto flex max-w-full items-end gap-1 overflow-x-auto rounded-xl border border-border px-2 py-1.5 [scrollbar-width:none] lg:overflow-visible"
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
    </div>
  );
}
