/**
 * The report's tabs and the URL hash that opens each one ("#job-fit").
 * Pure, so the hash mapping is unit-tested and shared by the tab bar and the
 * command palette.
 */

export const REPORT_TABS = [
  { id: "overview", label: "Overview" },
  { id: "skills", label: "Skills" },
  { id: "projects", label: "Projects" },
  { id: "achievements", label: "Achievements" },
  { id: "job-fit", label: "Job fit" },
  { id: "resume", label: "Resume" },
  { id: "interview", label: "Interview" },
  { id: "chat", label: "Chat" },
] as const;

export type ReportTabId = (typeof REPORT_TABS)[number]["id"];

/** Tabs that need a signed-in user (they call the AI or take private input). */
export const SIGNED_IN_TABS: readonly ReportTabId[] = ["job-fit", "resume", "interview", "chat"];

const IDS = new Set<string>(REPORT_TABS.map((tab) => tab.id));

export function isReportTabId(value: string): value is ReportTabId {
  return IDS.has(value);
}

/** "#job-fit" → "job-fit"; anything else (empty, "#sample", "#main") → null, so other anchors keep working. */
export function tabFromHash(hash: string): ReportTabId | null {
  const id = decodeURIComponent(hash.replace(/^#/, "")).trim().toLowerCase();
  return isReportTabId(id) ? id : null;
}

/** The URL for a tab: the current path and query, with the hash set (or removed for the first tab). */
export function urlForTab(href: string, tab: ReportTabId): string {
  const url = new URL(href);
  url.hash = tab === "overview" ? "" : tab;
  return url.toString();
}

/** Opens the Job fit tab's resume step for a three-way match (fired by ⌘K). */
export const OPEN_THREE_WAY_EVENT = "devpulse:open-three-way";
