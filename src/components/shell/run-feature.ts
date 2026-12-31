"use client";

import { openViva } from "@/components/interview/viva-session";
import { OPEN_TAB_EVENT } from "@/components/report/hub/report-tabs";
import type { ReportAction } from "@/lib/features";
import { OPEN_LAUNCHER_EVENT } from "@/lib/features";
import { OPEN_THREE_WAY_EVENT } from "@/lib/report-tabs";
import { prefersReducedMotion } from "@/lib/use-in-view";
import { openXray } from "@/components/report/xray/xray-context";
import { openReadmeCards } from "@/components/report/readme-cards";
import { toast } from "@/components/ui/toast";
import { openRecruiterLink } from "@/components/brief/recruiter-links";
import { openCard } from "@/lib/dev-card";
import { openWrapped } from "@/lib/wrapped";

/** Whether a report (the hub with its tabs) is on this page. */
export const reportOnPage = () => typeof document !== "undefined" && Boolean(document.querySelector('[data-testid="report-tabs"]'));

export const openLauncher = () => window.dispatchEvent(new Event(OPEN_LAUNCHER_EVENT));

function scrollTo(selector: string) {
  const element = document.querySelector<HTMLElement>(selector);
  element?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
}

const openTab = (tab: string) => window.dispatchEvent(new CustomEvent(OPEN_TAB_EVENT, { detail: tab }));

/** Runs a report feature on the report that's on the page. */
export function runReportAction(action: ReportAction): void {
  switch (action.type) {
    case "tab":
      // The tab bar scrolls itself into view.
      openTab(action.tab);
      break;
    case "wrapped":
      openWrapped();
      break;
    case "card":
      openCard();
      break;
    case "story": {
      // The story is its own page: the real report's, or the landing sample's.
      const url = document.querySelector<HTMLElement>("[data-story-url]")?.dataset.storyUrl;
      if (url) window.location.assign(url);
      break;
    }
    case "readme":
      // README cards need a stored report, so they live on real reports, not the static sample.
      if (document.querySelector('[data-testid="readme-cards"]')) openReadmeCards();
      else toast("Analyze your own profile, then open README cards from your report");
      break;
    case "viva":
      // The viva is mounted only for signed-in users; otherwise the tab explains why.
      if (document.querySelector('[data-testid="viva-dialog"]')) openViva();
      else openTab("interview");
      break;
    case "xray":
      // The diagram needs a stored report; the landing sample shows its projects instead.
      if (document.querySelector('[data-testid="xray-view"]')) openXray();
      else openTab("projects");
      break;
    case "three-way":
      openTab("job-fit");
      window.dispatchEvent(new Event(OPEN_THREE_WAY_EVENT));
      break;
    case "recruiter":
      // Mounted only on your own signed-in report view.
      if (document.querySelector('[data-testid="recruiter-link-dialog"]')) openRecruiterLink();
      else toast("Sign in and open a report, then make a recruiter link from Share");
      break;
    case "scroll":
      // The timeline card appears with the second analysis.
      if (action.target === "score-timeline-section" && !document.querySelector(`[data-testid="${action.target}"]`)) {
        toast("The score timeline appears once this profile has been analyzed twice");
        break;
      }
      if (action.tab) openTab(action.tab);
      requestAnimationFrame(() => scrollTo(`[data-testid="${action.target}"]`));
      break;
  }
}
