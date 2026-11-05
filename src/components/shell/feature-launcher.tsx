"use client";

import { ArrowUpRight, Lock, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "@/components/ui/toast";
import { type Feature, FEATURE_SECTIONS, FEATURES, OPEN_LAUNCHER_EVENT, sectionOf } from "@/lib/features";
import { FeatureGlyph } from "./feature-icons";
import { reportOnPage, runReportAction } from "./run-feature";

/** The same three sections as the landing showcase, then the site pages. Report tools first in each. */
const SECTIONS: Array<{ title: string; hint: string; pick: (feature: Feature) => boolean }> = [
  ...FEATURE_SECTIONS.map((section) => ({ title: section.label, hint: section.description, pick: (feature: Feature) => sectionOf(feature) === section.id })),
  { title: "Explore", hint: "Public pages", pick: (feature) => feature.kind === "page" && sectionOf(feature) === null },
];
const byKind = (a: Feature, b: Feature) => Number(a.kind === "page") - Number(b.kind === "page");

/** Every feature on one sheet. Opened from the sidebar, the mobile nav, the tools dock and ⌘K. */
export function FeatureLauncher({ signedIn }: { signedIn: boolean }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [onReport, setOnReport] = useState(false);

  useEffect(() => {
    const show = () => {
      setOnReport(reportOnPage());
      if (!dialog.current?.open) dialog.current?.showModal();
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

  return (
    <dialog
      ref={dialog}
      aria-label="All features"
      onClick={(event) => {
        if (event.target === dialog.current) close();
      }}
      data-print-hide
      data-testid="feature-launcher"
      className="m-0 mx-auto mt-[6vh] max-h-[88vh] w-[min(56rem,calc(100vw-1.5rem))] overflow-hidden rounded-xl border border-border bg-card p-0 text-foreground shadow-float backdrop:bg-black/55 open:animate-in open:fade-in-0 open:zoom-in-95"
    >
      <div className="flex items-center justify-between border-b border-border px-5 py-4">
        <div>
          <p className="font-mono text-xs text-subtle-foreground">devpulse / features</p>
          <h2 className="mt-1 text-lg font-semibold">Everything DevPulse can do</h2>
        </div>
        <button type="button" onClick={close} aria-label="Close" className="grid size-8 place-items-center rounded-md border border-border text-muted-foreground hover:bg-muted hover:text-foreground">
          <X aria-hidden="true" className="size-4" />
        </button>
      </div>
      <div className="thin-scroll max-h-[calc(88vh-5rem)] space-y-6 overflow-y-auto p-5">
        {SECTIONS.map((section) => (
          <section key={section.title} aria-label={section.title}>
            <p className="mb-2.5 flex items-baseline gap-2 text-sm font-semibold">
              {section.title}
              <span className="text-xs font-normal text-subtle-foreground">{section.hint}</span>
            </p>
            <ul className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.filter(section.pick).sort(byKind).map((feature) => {
                const locked = feature.requiresAuth && !signedIn;
                return (
                  <li key={feature.id}>
                    <button
                      type="button"
                      onClick={() => choose(feature)}
                      className="group flex h-full w-full items-start gap-3 rounded-lg p-2.5 text-left transition-colors hover:bg-muted"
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
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </dialog>
  );
}
