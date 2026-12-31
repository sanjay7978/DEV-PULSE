"use client";

import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useOpenedOnce } from "@/components/ui/use-opened-once";
import { startNavigation } from "./navigation-progress";
import { FeatureBrowser } from "@/components/features/feature-browser";
import { toast } from "@/components/ui/toast";
import { type Feature, FEATURE_SECTIONS, FEATURES, OPEN_LAUNCHER_EVENT, sectionOf } from "@/lib/features";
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
  const [onSample, setOnSample] = useState(false);
  const [opened, markOpened] = useOpenedOnce();

  useEffect(() => {
    const show = () => {
      setOnReport(reportOnPage());
      setOnSample(document.querySelector("[data-sample-report]") !== null);
      markOpened();
      if (!dialog.current?.open) dialog.current?.showModal();
    };
    window.addEventListener(OPEN_LAUNCHER_EVENT, show);
    return () => window.removeEventListener(OPEN_LAUNCHER_EVENT, show);
  }, [markOpened]);

  const close = () => dialog.current?.close();

  function choose(feature: Feature) {
    close();
    if (onSample && !signedIn && feature.sampleTab) {
      runReportAction({ type: "tab", tab: feature.sampleTab });
      return;
    }
    if (feature.kind === "page") {
      if (feature.requiresAuth && !signedIn) window.location.href = "/api/auth/login";
      else {
        startNavigation();
        router.push(feature.href);
      }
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
      className="m-0 mx-auto mt-[6vh] max-h-[88vh] w-[min(60rem,calc(100vw-1.5rem))] overflow-hidden rounded-xl border border-border bg-card p-0 text-foreground shadow-float backdrop:bg-black/55 dialog-in"
    >
      {opened && (
      <>
      <div className="flex items-center justify-between border-b border-border px-5 py-4">
        <div>
          <p className="font-mono text-xs text-subtle-foreground">devpulse / features</p>
          <h2 className="mt-1 text-lg font-semibold">Everything DevPulse can do</h2>
        </div>
        <button type="button" onClick={close} aria-label="Close" className="grid size-8 place-items-center rounded-md border border-border text-muted-foreground hover:bg-muted hover:text-foreground">
          <X aria-hidden="true" className="size-4" />
        </button>
      </div>
      <div className="p-5">
        <FeatureBrowser
          variant="compact"
          signedIn={signedIn}
          sample={onSample}
          lead="constellation"
          onRun={choose}
          groups={SECTIONS.map((section) => ({ title: section.title, hint: section.hint, features: FEATURES.filter(section.pick).sort(byKind) }))}
        />
      </div>
      </>
      )}
    </dialog>
  );
}
