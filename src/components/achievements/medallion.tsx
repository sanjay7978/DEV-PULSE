import {
  Blocks,
  BookOpenText,
  ChartColumn,
  Container,
  Database,
  Gem,
  GitCommitHorizontal,
  GitFork,
  Repeat,
  Sprout,
  Star,
  Users,
  Braces,
  CalendarDays,
  Coffee,
  Flame,
  FlaskConical,
  Hammer,
  Hourglass,
  Languages,
  Layers,
  Layers3,
  type LucideIcon,
  Pickaxe,
  Rocket,
  Scale,
  ShieldCheck,
  Sparkles,
  Sun,
  Trophy,
  UserRound,
  Workflow,
} from "lucide-react";
import type { AchievementIcon, Tier } from "@/lib/achievements";
import { cn } from "@/lib/utils";

export const ACHIEVEMENT_ICONS: Record<AchievementIcon, LucideIcon> = {
  flask: FlaskConical,
  workflow: Workflow,
  shield: ShieldCheck,
  gem: Gem,
  book: BookOpenText,
  braces: Braces,
  scale: Scale,
  layers: Layers,
  stack: Layers3,
  blocks: Blocks,
  sparkles: Sparkles,
  languages: Languages,
  database: Database,
  container: Container,
  rocket: Rocket,
  flame: Flame,
  calendar: CalendarDays,
  sun: Sun,
  repeat: Repeat,
  coffee: Coffee,
  hourglass: Hourglass,
  chart: ChartColumn,
  sprout: Sprout,
  hammer: Hammer,
  pickaxe: Pickaxe,
  git: GitCommitHorizontal,
  user: UserRound,
  star: Star,
  fork: GitFork,
  users: Users,
  trophy: Trophy,
};

/** Metal stops per tier: locked, bronze, silver, gold, platinum (an icy, prismatic white). */
const METAL: Record<Tier, [string, string, string]> = {
  0: ["#3d444d", "#2a3038", "#1c2128"],
  1: ["#f6c99a", "#cd7f32", "#7a4519"],
  2: ["#ffffff", "#c3cad3", "#68717d"],
  3: ["#fff4b8", "#f2c94c", "#a2720b"],
  4: ["#ffffff", "#bfe6ff", "#6f8fb3"],
};
export const TIER_HEX: Record<Tier, string> = { 0: "#6e7681", 1: "#cd7f32", 2: "#c3cad3", 3: "#f2c94c", 4: "#9fdcff" };

const HEX = "50,3 92,27 92,73 50,97 8,73 8,27";
const INNER = "50,11 85,31 85,69 50,89 15,69 15,31";

/**
 * A badge medallion: a hexagon in its tier's metal with the badge's icon.
 * Hook-free SVG, so it renders on the server and without JavaScript.
 * `popping` plays the unlock animation once.
 */
export function Medallion({ icon, tier, size = 72, popping = false, className }: { icon: AchievementIcon; tier: Tier; size?: number; popping?: boolean; className?: string }) {
  const Icon = ACHIEVEMENT_ICONS[icon];
  const [light, mid, dark] = METAL[tier];
  const id = `medal-${tier}`;
  return (
    <span className={cn("medallion relative inline-grid shrink-0 place-items-center", className)} data-tier={tier} data-popping={popping || undefined} style={{ width: size, height: size }}>
      {popping && <span aria-hidden="true" className="medallion-burst" style={{ "--burst": TIER_HEX[tier] } as React.CSSProperties} />}
      <svg viewBox="0 0 100 100" className="absolute inset-0 size-full" aria-hidden="true">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={light} />
            <stop offset="55%" stopColor={mid} />
            <stop offset="100%" stopColor={dark} />
          </linearGradient>
          <linearGradient id="medal-prism" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#ff9bd6" />
            <stop offset="35%" stopColor="#9fdcff" />
            <stop offset="65%" stopColor="#b9ffcf" />
            <stop offset="100%" stopColor="#d9b8ff" />
          </linearGradient>
          <linearGradient id={`${id}-face`} x1="0" y1="1" x2="1" y2="0">
            <stop offset="0%" stopColor={dark} />
            <stop offset="100%" stopColor={mid} />
          </linearGradient>
        </defs>
        <polygon points={HEX} fill={`url(#${id})`} stroke={tier === 0 ? "#6e7681" : "none"} strokeDasharray={tier === 0 ? "4 4" : undefined} strokeWidth={tier === 0 ? 2 : 0} />
        {tier === 4 && <polygon points={HEX} fill="none" stroke="url(#medal-prism)" strokeWidth="3" />}
        <polygon points={INNER} fill={`url(#${id}-face)`} stroke={light} strokeOpacity={tier === 0 ? 0.2 : 0.6} strokeWidth="1.5" />
      </svg>
      <span aria-hidden="true" className="medallion-shine" />
      <Icon aria-hidden="true" className={cn("relative", tier === 0 ? "text-[#8b949e]" : tier === 2 || tier === 4 ? "text-[#24324a]" : "text-white drop-shadow-[0_1px_1px_rgb(0_0_0/0.45)]")} style={{ width: size * 0.36, height: size * 0.36 }} />
    </span>
  );
}
