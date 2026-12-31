/**
 * The report's tabs and the URL hash that opens each one ("#job-fit").
 * Pure, so the hash mapping is unit-tested and shared by the tab bar and the
 * command palette.
 */

export const REPORT_TABS = [
  { id: "overview", label: "Overview", help: "The score, what it is made of and the strongest evidence." },
  { id: "skills", label: "Skills", help: "Every technology, split into proven in code and only mentioned." },
  { id: "projects", label: "Projects", help: "Each inspected repository, with its commits, tests and CI." },
  { id: "job-fit", label: "Job fit", help: "Paste a job description and see what the code proves." },
  { id: "resume", label: "Resume", help: "Check every resume claim against the code." },
  { id: "code", label: "Code", help: "Open the exact lines and the architecture behind each project." },
  { id: "interview", label: "Interview", help: "Questions about the code itself (AI Viva), questions from these repos, and a mock interview." },
  { id: "roadmap", label: "Roadmap", help: "Skill-gap plans that tick off when the code shows it." },
  { id: "chat", label: "Chat", help: "Ask anything about the profile; answers cite sources." },
  { id: "showcase", label: "Showcase", help: "Turn the evidence into something worth sharing." },
] as const;

export type ReportTabId = (typeof REPORT_TABS)[number]["id"];

/** Tabs that need a signed-in user (they call the AI or take private input). */
export const SIGNED_IN_TABS: readonly ReportTabId[] = ["job-fit", "resume", "interview", "roadmap", "chat"];

/**
 * The ways to read a report; each owns some tabs. Profile (what the public
 * code shows) opens first; Hire, Learn and Share are the tools built on it.
 */
export const REPORT_MODES = [
  { id: "profile", label: "Profile", help: "What the public code shows: the score, the skills and the projects.", tabs: ["overview", "skills", "projects"] },
  { id: "hire", label: "Hire", help: "Hold the profile up against a job description or a resume.", tabs: ["job-fit", "resume"] },
  { id: "learn", label: "Learn", help: "Dig into the code, practise interviews and plan what to build next.", tabs: ["code", "interview", "roadmap", "chat"] },
  { id: "share", label: "Share", help: "Cards and stories made from the same evidence.", tabs: ["showcase"] },
] as const satisfies ReadonlyArray<{ id: string; label: string; help: string; tabs: readonly ReportTabId[] }>;

export type ReportModeId = (typeof REPORT_MODES)[number]["id"];

export function modeOfTab(tab: ReportTabId): ReportModeId {
  return (REPORT_MODES.find((mode) => (mode.tabs as readonly ReportTabId[]).includes(tab)) ?? REPORT_MODES[0]).id;
}

export function firstTabOf(mode: ReportModeId): ReportTabId {
  return REPORT_MODES.find((entry) => entry.id === mode)!.tabs[0];
}

const IDS = new Set<string>(REPORT_TABS.map((tab) => tab.id));

/** Tabs that no longer exist, and the tab an old link to them opens. */
const RETIRED: Record<string, ReportTabId> = { achievements: "showcase" };

export function isReportTabId(value: string): value is ReportTabId {
  return IDS.has(value);
}

/** "#job-fit" → "job-fit"; anything else (empty, "#sample", "#main") → null, so other anchors keep working. */
export function tabFromHash(hash: string): ReportTabId | null {
  const id = decodeURIComponent(hash.replace(/^#/, "")).trim().toLowerCase();
  if (Object.hasOwn(RETIRED, id)) return RETIRED[id];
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
