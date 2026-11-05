import type { ReportTabId } from "@/lib/report-tabs";

/**
 * Every DevPulse feature in one list. The sidebar, the feature launcher, the
 * mobile sheet, the landing bento and the ⌘K page list all read from here,
 * so a feature can't be reachable from one place and missing from another.
 * Pure data: icons are names, mapped to components in the client.
 */

export type FeatureIcon =
  | "home"
  | "dashboard"
  | "compare"
  | "shortlist"
  | "resume"
  | "roadmap"
  | "trust"
  | "sample"
  | "constellation"
  | "proof"
  | "xray"
  | "wrapped"
  | "interview"
  | "three-way"
  | "job-fit"
  | "chat"
  | "skills"
  | "history"
  | "badge"
  | "card"
  | "achievements"
  | "readme"
  | "versus"
  | "symphony"
  | "story"
  | "roast";

/** What opening a report feature does when a report is on the page. */
export type ReportAction =
  | { type: "tab"; tab: ReportTabId }
  | { type: "wrapped" }
  | { type: "card" }
  | { type: "readme" }
  | { type: "symphony" }
  | { type: "story" }
  | { type: "roast" }
  | { type: "mock" }
  | { type: "three-way" }
  | { type: "scroll"; target: string; tab?: ReportTabId };

interface BaseFeature {
  id: string;
  label: string;
  /** One line, shown in the launcher and the bento. */
  description: string;
  icon: FeatureIcon;
  keywords: string;
  requiresAuth: boolean;
}

export interface PageFeature extends BaseFeature {
  kind: "page";
  href: string;
  group: "workspace" | "explore";
  /** The label in the ⌘K palette, when it differs. */
  paletteLabel?: string;
}

export interface ReportFeature extends BaseFeature {
  kind: "report";
  action: ReportAction;
}

export type Feature = PageFeature | ReportFeature;

export const FEATURES: Feature[] = [
  { kind: "page", id: "home", label: "Home", href: "/", group: "explore", icon: "home", description: "The landing page and a sample report.", keywords: "landing sample start", requiresAuth: false },
  {
    kind: "page",
    id: "dashboard",
    label: "Dashboard",
    href: "/dashboard",
    group: "workspace",
    icon: "dashboard",
    description: "Analyze any GitHub profile and open its full report.",
    keywords: "analyze report search profile",
    requiresAuth: true,
  },
  {
    kind: "page",
    id: "compare",
    label: "Compare",
    paletteLabel: "Compare profiles",
    href: "/compare",
    group: "workspace",
    icon: "compare",
    description: "Two profiles side by side, signal by signal.",
    keywords: "side by side two vs",
    requiresAuth: true,
  },
  {
    kind: "page",
    id: "versus",
    label: "Versus",
    paletteLabel: "Versus: battle two developers",
    href: "/versus",
    group: "workspace",
    icon: "versus",
    description: "Two developers, six rounds, a winner. Every round won with proof.",
    keywords: "battle fight vs challenge rounds winner duel",
    requiresAuth: true,
  },
  {
    kind: "page",
    id: "shortlist",
    label: "Shortlist",
    href: "/shortlist",
    group: "workspace",
    icon: "shortlist",
    description: "Rank many candidates against one job, export CSV.",
    keywords: "rank many candidates csv",
    requiresAuth: true,
  },
  {
    kind: "page",
    id: "resume-check",
    label: "Resume check",
    href: "/resume-check",
    group: "workspace",
    icon: "resume",
    description: "Check every resume claim against the code.",
    keywords: "cv claims pdf upload lines",
    requiresAuth: true,
  },
  {
    kind: "page",
    id: "roadmaps",
    label: "Roadmaps",
    paletteLabel: "My roadmaps",
    href: "/roadmap",
    group: "workspace",
    icon: "roadmap",
    description: "Skill-gap plans that tick off when the code shows it.",
    keywords: "skill gap plan milestones learn progress",
    requiresAuth: true,
  },
  {
    kind: "page",
    id: "trust",
    label: "Trust",
    paletteLabel: "Trust: try to fool the engine",
    href: "/trust",
    group: "explore",
    icon: "trust",
    description: "Try to fool the engine. See every AI guardrail and eval.",
    keywords: "how score works methodology ai guardrails evals privacy data",
    requiresAuth: false,
  },
  {
    kind: "report",
    id: "constellation",
    label: "Code constellation",
    icon: "constellation",
    action: { type: "scroll", target: "constellation" },
    description: "Every repo as a star, linked by shared technology.",
    keywords: "sky stars map repos 3d",
    requiresAuth: false,
  },
  {
    kind: "report",
    id: "proofs",
    label: "Show me the code",
    icon: "proof",
    action: { type: "tab", tab: "skills" },
    description: "Open the exact lines behind every skill and signal.",
    keywords: "proof evidence lines snippet",
    requiresAuth: false,
  },
  {
    kind: "report",
    id: "xray",
    label: "Repo X-ray",
    icon: "xray",
    action: { type: "scroll", target: "projects-grid", tab: "projects" },
    description: "See any project's architecture as a live diagram.",
    keywords: "architecture diagram layers structure",
    requiresAuth: false,
  },
  {
    kind: "report",
    id: "wrapped",
    label: "DevPulse Wrapped",
    icon: "wrapped",
    action: { type: "wrapped" },
    description: "The year in code, as a story you can share.",
    keywords: "year recap story share",
    requiresAuth: false,
  },
  {
    kind: "report",
    id: "story",
    label: "Origin story",
    icon: "story",
    action: { type: "story" },
    description: "The whole journey as a timeline: first project, first of every skill, first tests.",
    keywords: "timeline journey history milestones beginning first journey chapters",
    requiresAuth: false,
  },
  {
    kind: "report",
    id: "roast",
    label: "Roast or toast",
    icon: "roast",
    action: { type: "roast" },
    description: "A cheeky roast or a proud toast about the profile, with the receipts.",
    keywords: "roast toast funny joke burn compliment praise one-liner",
    requiresAuth: false,
  },
  {
    kind: "report",
    id: "symphony",
    label: "Code symphony",
    icon: "symphony",
    action: { type: "symphony" },
    description: "Your contribution calendar, played as music. Every note is a real day.",
    keywords: "music sound audio song play listen calendar wav",
    requiresAuth: false,
  },
  {
    kind: "report",
    id: "card",
    label: "Developer card",
    icon: "card",
    action: { type: "card" },
    description: "A holographic trading card, earned from real code.",
    keywords: "trading card holo collectible rarity share pack",
    requiresAuth: false,
  },
  {
    kind: "report",
    id: "achievements",
    label: "Achievements",
    icon: "achievements",
    action: { type: "tab", tab: "achievements" },
    description: "31 badges, Bronze to Platinum, each earned from real code.",
    keywords: "badges medals trophies unlock levels gold silver bronze",
    requiresAuth: false,
  },
  {
    kind: "report",
    id: "readme",
    label: "README cards",
    icon: "readme",
    action: { type: "readme" },
    description: "Animated cards for your GitHub profile README, from your report.",
    keywords: "github profile readme embed svg stats streak skills badge share",
    requiresAuth: false,
  },
  {
    kind: "report",
    id: "job-fit",
    label: "Job fit",
    icon: "job-fit",
    action: { type: "tab", tab: "job-fit" },
    description: "Paste a job description, see what the code proves.",
    keywords: "jd job description match requirements",
    requiresAuth: true,
  },
  {
    kind: "report",
    id: "three-way",
    label: "Three-way match",
    icon: "three-way",
    action: { type: "three-way" },
    description: "Job, resume and GitHub in one Venn diagram.",
    keywords: "venn resume job github gaps hidden",
    requiresAuth: true,
  },
  {
    kind: "report",
    id: "mock-interview",
    label: "Mock interview",
    icon: "interview",
    action: { type: "mock" },
    description: "Answer out loud about your own repos, get scored.",
    keywords: "voice practice questions speak",
    requiresAuth: true,
  },
  {
    kind: "report",
    id: "chat",
    label: "Profile chat",
    icon: "chat",
    action: { type: "tab", tab: "chat" },
    description: "Ask anything about the profile, answers cite sources.",
    keywords: "ask question rag citations",
    requiresAuth: true,
  },
];

export const pageFeatures = (): PageFeature[] => FEATURES.filter((feature): feature is PageFeature => feature.kind === "page");
export const reportFeatures = (): ReportFeature[] => FEATURES.filter((feature): feature is ReportFeature => feature.kind === "report");

/** Pages in a sidebar group, without the pages a signed-out visitor can't open. */
export function navItems(group: PageFeature["group"], signedIn: boolean): PageFeature[] {
  return pageFeatures().filter((feature) => feature.group === group && (signedIn || !feature.requiresAuth));
}

/** Whether a nav item is the current page: exact for "/", prefix otherwise. */
export function isActive(href: string, pathname: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Opens a report feature (or a page), as fired by the launcher, the tools dock and the landing bento. */
export const OPEN_FEATURE_EVENT = "devpulse:open-feature";
export const OPEN_LAUNCHER_EVENT = "devpulse:open-launcher";

/**
 * The three ways the landing showcase and the launcher group features, so a
 * visitor learns one map: read the evidence, show it off, use it to get hired.
 * Home and Trust are site pages, not tools, so they sit in no section.
 */
export type FeatureSection = "understand" | "share" | "hire";

export const FEATURE_SECTIONS: ReadonlyArray<{ id: FeatureSection; label: string; description: string }> = [
  { id: "understand", label: "Understand", description: "See what the code actually proves, down to the line." },
  { id: "share", label: "Share", description: "Turn the evidence into something worth posting." },
  { id: "hire", label: "Get hired", description: "Hold the profile up against a job, a resume or an interview." },
];

const SECTION_OF: Record<string, FeatureSection> = {
  dashboard: "understand",
  constellation: "understand",
  proofs: "understand",
  xray: "understand",
  achievements: "understand",
  chat: "understand",
  compare: "understand",
  wrapped: "share",
  story: "share",
  symphony: "share",
  card: "share",
  roast: "share",
  readme: "share",
  versus: "share",
  "job-fit": "hire",
  "three-way": "hire",
  "mock-interview": "hire",
  "resume-check": "hire",
  roadmaps: "hire",
  shortlist: "hire",
};

export const sectionOf = (feature: Feature): FeatureSection | null => SECTION_OF[feature.id] ?? null;

/** The features in a section, in registry order. */
export const featuresInSection = (section: FeatureSection): Feature[] => FEATURES.filter((feature) => sectionOf(feature) === section);
