"use client";

import { ArrowUpRight, Lock, X } from "lucide-react";
import { motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "@/components/ui/toast";
import { type Feature, FEATURES, OPEN_LAUNCHER_EVENT } from "@/lib/features";
import { cn } from "@/lib/utils";
import { FeatureGlyph } from "./feature-icons";
import { reportOnPage, runReportAction } from "./run-feature";
import { useReducedMotion } from "@/components/motion/use-reduced-motion";

const SECTIONS: Array<{ title: string; hint: string; pick: (feature: Feature) => boolean }> = [
  { title: "Workspace", hint: "Pages", pick: (feature) => feature.kind === "page" && feature.group === "workspace" },
  { title: "Inside every report", hint: "Opens on the report you're viewing", pick: (feature) => feature.kind === "report" },
  { title: "Explore", hint: "Public", pick: (feature) => feature.kind === "page" && feature.group === "explore" },
];

/** Every feature on one sheet. Opened from the sidebar, the mobile nav, the tools dock and ⌘K. */
export function FeatureLauncher({ signedIn }: { signedIn: boolean }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [onReport, setOnReport] = useState(false);
  const reduced = useReducedMotion();

  useEffect(() => {
    const show = () => {
      setOnReport(reportOnPage());
      if (!dialog.current?.open) dialog.current?.showModal();
      setOpen(true);
    };
    window.addEventListener(OPEN_LAUNCHER_EVENT, show);
    return () => window.removeEventListener(OPEN_LAUNCHER_EVENT, show);
  }, []);

  const close = () => dialog.current?.close();

  function choose(feature: Feature) {
    close();
    if (feature.kind === "page") {
      if (feature.requiresAuth && !signedIn) window.location.href = "/api/auth/login";
      else router.push(feature.href);
      return;
    }
    if (onReport) {
      runReportAction(feature.action);
      return;
    }
    // Report features need a report: the dashboard makes one; the landing page has a sample.
    if (signedIn) {
      toast(`Analyze a profile, then open ${feature.label} from its report`);
      router.push("/dashboard");
    } else {
      router.push("/#sample");
    }
  }

  let index = 0;
  return (
    <dialog
      ref={dialog}
      aria-label="All features"
      onClose={() => setOpen(false)}
      onClick={(event) => {
        if (event.target === dialog.current) close();
      }}
      data-print-hide
      data-testid="feature-launcher"
      className="glass-blur m-0 mx-auto mt-[6vh] max-h-[88vh] w-[min(56rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-border p-0 text-foreground shadow-2xl backdrop:bg-black/55 backdrop:backdrop-blur-sm open:animate-in open:fade-in-0 open:zoom-in-95"
    >
      <div className="flex items-center justify-between border-b border-border px-5 py-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-subtle-foreground">devpulse / features</p>
          <h2 className="mt-1 text-lg font-semibold">Everything DevPulse can do</h2>
        </div>
        <button type="button" onClick={close} aria-label="Close" className="grid size-9 place-items-center rounded-lg border border-border text-muted-foreground hover:bg-muted hover:text-foreground">
          <X aria-hidden="true" className="size-4" />
        </button>
      </div>
      <div className="thin-scroll max-h-[calc(88vh-5rem)] space-y-6 overflow-y-auto p-5">
        {SECTIONS.map((section) => (
          <section key={section.title} aria-label={section.title}>
            <p className="mb-2.5 flex items-baseline gap-2 text-sm font-semibold">
              {section.title}
              <span className="font-mono text-[11px] font-normal text-subtle-foreground">{section.hint}</span>
            </p>
            <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.filter(section.pick).map((feature) => {
                const locked = feature.requiresAuth && !signedIn;
                const delay = index++ * 0.025;
                return (
                  <motion.li
                    key={feature.id}
                    initial={reduced ? false : { opacity: 0, y: 10, scale: 0.98 }}
                    animate={open ? { opacity: 1, y: 0, scale: 1 } : undefined}
                    transition={{ delay, type: "spring", stiffness: 420, damping: 32 }}
                  >
                    <button
                      type="button"
                      onClick={() => choose(feature)}
                      className={cn(
                        "spotlight group flex h-full w-full items-start gap-3 rounded-xl border border-border bg-card/70 p-3 text-left transition-[border-color,transform,background-color] duration-200 hover:-translate-y-0.5 hover:border-border-strong hover:bg-card",
                      )}
                      onMouseMove={(event) => {
                        const rect = event.currentTarget.getBoundingClientRect();
                        event.currentTarget.style.setProperty("--mx", `${event.clientX - rect.left}px`);
                        event.currentTarget.style.setProperty("--my", `${event.clientY - rect.top}px`);
                      }}
                    >
                      <FeatureGlyph icon={feature.icon} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5 text-sm font-medium">
                          {feature.label}
                          {locked && <Lock aria-label="Sign in to use" className="size-3 text-subtle-foreground" />}
                        </span>
                        <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{feature.description}</span>
                      </span>
                      <ArrowUpRight aria-hidden="true" className="size-4 shrink-0 text-subtle-foreground opacity-0 transition-all group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100" />
                    </button>
                  </motion.li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </dialog>
  );
}
