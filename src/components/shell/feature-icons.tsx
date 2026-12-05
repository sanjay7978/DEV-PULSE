import {
  BadgeCheck,
  Blend,
  Boxes,
  BriefcaseBusiness,
  FileCheck2,
  FileCode2,
  FileText,
  GitCompareArrows,
  History,
  House,
  LayoutDashboard,
  ListOrdered,
  type LucideIcon,
  MessageSquareCode,
  MessagesSquare,
  Milestone,
  Flame,
  Music,
  Mic,
  Orbit,
  Route,
  ScanSearch,
  ShieldCheck,
  Sparkles,
  Swords,
  LayoutTemplate,
  Trophy,
  Wrench,
  WalletCards,
} from "lucide-react";
import type { FeatureIcon } from "@/lib/features";

export const FEATURE_ICONS: Record<FeatureIcon, LucideIcon> = {
  home: House,
  dashboard: LayoutDashboard,
  compare: GitCompareArrows,
  shortlist: ListOrdered,
  resume: FileCheck2,
  roadmap: Route,
  trust: ShieldCheck,
  sample: FileText,
  constellation: Orbit,
  proof: FileCode2,
  xray: ScanSearch,
  wrapped: Sparkles,
  interview: Mic,
  "three-way": Blend,
  "job-fit": BriefcaseBusiness,
  chat: MessagesSquare,
  skills: Boxes,
  history: History,
  badge: BadgeCheck,
  card: WalletCards,
  achievements: Trophy,
  readme: LayoutTemplate,
  versus: Swords,
  symphony: Music,
  story: Milestone,
  roast: Flame,
  viva: MessageSquareCode,
  fix: Wrench,
  recruiter: BriefcaseBusiness,
};

/** One accent per feature, from the star palette, for icon tiles. */
export const FEATURE_TINTS: Record<FeatureIcon, string> = {
  home: "var(--star-other)",
  dashboard: "var(--star-2)",
  compare: "var(--star-5)",
  shortlist: "var(--star-3)",
  resume: "var(--star-4)",
  roadmap: "var(--star-1)",
  trust: "var(--star-1)",
  sample: "var(--star-other)",
  constellation: "var(--star-2)",
  proof: "var(--star-1)",
  xray: "var(--star-5)",
  wrapped: "var(--star-3)",
  interview: "var(--star-4)",
  "three-way": "var(--star-5)",
  "job-fit": "var(--star-2)",
  chat: "var(--star-1)",
  skills: "var(--star-2)",
  history: "var(--star-other)",
  badge: "var(--star-1)",
  card: "var(--star-3)",
  achievements: "var(--star-3)",
  readme: "var(--star-1)",
  versus: "var(--star-4)",
  symphony: "var(--star-1)",
  story: "var(--contrib-4)",
  roast: "var(--star-4)",
  viva: "var(--star-1)",
  fix: "var(--star-2)",
  recruiter: "var(--star-1)",
};

export function FeatureGlyph({ icon, className = "size-9", iconClassName = "size-4" }: { icon: FeatureIcon; className?: string; iconClassName?: string }) {
  const Icon = FEATURE_ICONS[icon];
  const tint = FEATURE_TINTS[icon];
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center rounded-lg border ${className}`}
      style={{ color: tint, borderColor: `color-mix(in oklab, ${tint} 35%, transparent)`, background: `color-mix(in oklab, ${tint} 12%, transparent)` }}
    >
      <Icon className={iconClassName} />
    </span>
  );
}
