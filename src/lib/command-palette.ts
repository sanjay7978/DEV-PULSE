import { REPORT_TABS, type ReportTabId } from "@/lib/report-tabs";
import { githubUsernameSchema } from "@/lib/schemas";

/**
 * What the command palette offers for a query. Pure, so the matching is
 * unit-tested; the component only renders and runs the commands.
 */

export type Command =
  | { id: string; kind: "go"; label: string; hint: string; href: string }
  | { id: string; kind: "tab"; label: string; hint: string; tab: ReportTabId }
  | { id: string; kind: "analyze"; label: string; hint: string; username: string }
  | { id: string; kind: "theme"; label: string; hint: string }
  | { id: string; kind: "wrapped"; label: string; hint: string }
  | { id: string; kind: "mock"; label: string; hint: string }
  | { id: string; kind: "three-way"; label: string; hint: string };

const PAGES: Array<{ label: string; href: string; keywords: string }> = [
  { label: "Home", href: "/", keywords: "landing sample start" },
  { label: "Dashboard", href: "/dashboard", keywords: "analyze report search profile" },
  { label: "Compare profiles", href: "/compare", keywords: "versus side by side two" },
  { label: "Shortlist", href: "/shortlist", keywords: "rank many candidates csv" },
  { label: "Resume check", href: "/resume-check", keywords: "cv claims pdf upload lines" },
  { label: "My roadmaps", href: "/roadmap", keywords: "skill gap plan milestones learn progress" },
  { label: "Trust: try to fool the engine", href: "/trust", keywords: "how score works methodology ai guardrails evals privacy data" },
];

const matches = (query: string, ...texts: string[]) => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const haystack = texts.join(" ").toLowerCase();
  return words.every((word) => haystack.includes(word));
};

export function paletteCommands(
  query: string,
  { onReport, wrapped = false, mock = false, threeWay = false }: { onReport: boolean; wrapped?: boolean; mock?: boolean; threeWay?: boolean },
): Command[] {
  const trimmed = query.trim().replace(/^@/, "");
  const commands: Command[] = [];

  if (onReport) {
    for (const tab of REPORT_TABS) {
      if (!query.trim() || matches(query, tab.label, "tab section", tab.id)) {
        commands.push({ id: `tab-${tab.id}`, kind: "tab", label: `Go to ${tab.label}`, hint: "Report tab", tab: tab.id });
      }
    }
  }
  if (wrapped && (!query.trim() || matches(query, "play wrapped year in code story recap"))) {
    commands.push({ id: "wrapped", kind: "wrapped", label: "Play Wrapped: the year in code", hint: "Story" });
  }
  if (mock && (!query.trim() || matches(query, "mock interview practice voice speak out loud"))) {
    commands.push({ id: "mock", kind: "mock", label: "Start a mock interview", hint: "Practice out loud" });
  }
  if (threeWay && (!query.trim() || matches(query, "three way match resume job description jd github claims gaps"))) {
    commands.push({ id: "three-way", kind: "three-way", label: "Three-way match: job, resume and GitHub", hint: "Job fit" });
  }
  for (const page of PAGES) {
    if (!query.trim() || matches(query, page.label, page.keywords)) {
      commands.push({ id: `go-${page.href}`, kind: "go", label: page.label, hint: "Page", href: page.href });
    }
  }
  if (!query.trim() || matches(query, "toggle theme dark light mode")) {
    commands.push({ id: "theme", kind: "theme", label: "Toggle dark / light theme", hint: "Appearance" });
  }
  // A word like "projects" is also a valid username: a matching page or tab wins, and "analyze" comes after it.
  const username = githubUsernameSchema.safeParse(trimmed);
  if (trimmed && username.success) {
    const analyze: Command = { id: "analyze", kind: "analyze", label: `Analyze @${username.data}`, hint: "Open their report", username: username.data };
    return commands.length > 0 ? [...commands, analyze] : [analyze];
  }
  return commands;
}
