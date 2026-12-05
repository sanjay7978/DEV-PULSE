import { pageFeatures } from "@/lib/features";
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
  | { id: string; kind: "card"; label: string; hint: string }
  | { id: string; kind: "symphony"; label: string; hint: string }
  | { id: string; kind: "story"; label: string; hint: string; href: string }
  | { id: string; kind: "roast"; label: string; hint: string }
  | { id: string; kind: "mock"; label: string; hint: string }
  | { id: string; kind: "viva"; label: string; hint: string }
  | { id: string; kind: "three-way"; label: string; hint: string }
  | { id: string; kind: "fix"; label: string; hint: string }
  | { id: string; kind: "timeline"; label: string; hint: string }
  | { id: string; kind: "recruiter"; label: string; hint: string }
  | { id: string; kind: "features"; label: string; hint: string };

// The pages come from the feature registry, so ⌘K and the sidebar can't drift.
const PAGES = pageFeatures().map((feature) => ({ label: feature.paletteLabel ?? feature.label, href: feature.href, keywords: feature.keywords }));

const matches = (query: string, ...texts: string[]) => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const haystack = texts.join(" ").toLowerCase();
  return words.every((word) => haystack.includes(word));
};

export function paletteCommands(
  query: string,
  {
    onReport,
    wrapped = false,
    symphony = false,
    story = null,
    roast = false,
    card = false,
    mock = false,
    viva = false,
    threeWay = false,
    fix = false,
    timeline = false,
    recruiter = false,
  }: {
    onReport: boolean;
    wrapped?: boolean;
    symphony?: boolean;
    story?: string | null;
    roast?: boolean;
    card?: boolean;
    mock?: boolean;
    viva?: boolean;
    threeWay?: boolean;
    fix?: boolean;
    timeline?: boolean;
    recruiter?: boolean;
  },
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
    commands.push({ id: "wrapped", kind: "wrapped", label: "Year in code", hint: "Story" });
  }
  if (symphony && (!query.trim() || matches(query, "code symphony music sound audio song play listen calendar"))) {
    commands.push({ id: "symphony", kind: "symphony", label: "Play the code symphony", hint: "Music" });
  }
  if (story && (!query.trim() || matches(query, "origin story timeline journey history milestones first"))) {
    commands.push({ id: "story", kind: "story", label: "Year in code: every year", hint: "Timeline", href: story });
  }
  if (roast && (!query.trim() || matches(query, "roast toast funny joke burn compliment praise"))) {
    commands.push({ id: "roast", kind: "roast", label: "Roast or toast this profile", hint: "Fun" });
  }
  if (card && (!query.trim() || matches(query, "dev card developer trading holo collectible rarity pack"))) {
    commands.push({ id: "card", kind: "card", label: "Open the dev card", hint: "Collectible" });
  }
  if (mock && (!query.trim() || matches(query, "mock interview practice voice speak out loud"))) {
    commands.push({ id: "mock", kind: "mock", label: "Start a mock interview", hint: "Practice out loud" });
  }
  if (viva && (!query.trim() || matches(query, "ai viva code snippet explain why questions defend your code"))) {
    commands.push({ id: "viva", kind: "viva", label: "AI Viva: questions about your code", hint: "Shows the lines" });
  }
  if (threeWay && (!query.trim() || matches(query, "three way match resume job description jd github claims gaps"))) {
    commands.push({ id: "three-way", kind: "three-way", label: "Three-way match: job, resume and GitHub", hint: "Job fit" });
  }
  if (fix && (!query.trim() || matches(query, "fix my profile improve raise score next steps quick wins commits"))) {
    commands.push({ id: "fix", kind: "fix", label: "Fix my profile", hint: "Smallest changes, biggest gains" });
  }
  if (timeline && (!query.trim() || matches(query, "score timeline history progress what changed over time trend"))) {
    commands.push({ id: "timeline", kind: "timeline", label: "Score timeline", hint: "What changed and why" });
  }
  if (recruiter && (!query.trim() || matches(query, "recruiter link brief share hiring manager application pdf one page"))) {
    commands.push({ id: "recruiter", kind: "recruiter", label: "Make a recruiter link", hint: "Private one-page brief" });
  }
  for (const page of PAGES) {
    if (!query.trim() || matches(query, page.label, page.keywords)) {
      commands.push({ id: `go-${page.href}`, kind: "go", label: page.label, hint: "Page", href: page.href });
    }
  }
  if (!query.trim() || matches(query, "all features launcher tools everything menu")) {
    commands.push({ id: "features", kind: "features", label: "All features", hint: "Launcher" });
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
