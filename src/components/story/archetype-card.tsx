import Image from "next/image";
import type { DevCard } from "@/lib/dev-card";
import { formatRange, type WrappedStats } from "@/lib/wrapped";
import { RING_SIZE, yearRing } from "@/lib/year-ring";

/** The year as a ring of days, with the avatar (or an initial) in the middle. */
function YearRing({ stats }: { stats: WrappedStats }) {
  // The card is dark in both themes, so the greens are the dark theme's: brighter for busier days.
  return (
    <div className="dark relative mx-auto w-[66cqw]">
      <svg viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`} className="h-auto w-full" aria-hidden="true">
        {yearRing(stats.days).map((path, level) => path && <path key={level} d={path} fill="none" strokeWidth={level === 0 ? 0.9 : 1.15} strokeLinecap="round" stroke={level === 0 ? "var(--night-border)" : `var(--contrib-${level})`} />)}
      </svg>
      <span className="absolute left-1/2 top-1/2 grid size-[27cqw] -translate-x-1/2 -translate-y-1/2 place-items-center overflow-hidden rounded-full bg-night-border text-[11cqw] font-semibold" aria-hidden="true">
        {stats.name.slice(0, 1).toUpperCase()}
        {stats.avatarUrl && <Image src={stats.avatarUrl} alt="" width={160} height={160} className="absolute inset-0 size-full object-cover" />}
      </span>
    </div>
  );
}

/** The front of the archetype card: hook-free, sized in container units like the developer card. Its frame and back are `HoloCard`'s. */
export function ArchetypeFace({ stats, card }: { stats: WrappedStats; card: DevCard }) {
  const numbers = [
    [stats.total.toLocaleString("en-US"), "contributions"],
    [stats.activeDays.toLocaleString("en-US"), "active days"],
    [stats.longestStreak ? String(stats.longestStreak.length) : "0", "day streak"],
  ];
  return (
    <div className="dev-card-face" data-testid="archetype-card">
      <p className="flex items-baseline justify-between gap-[3cqw] text-[3.2cqw] text-night-muted">
        <span className="truncate font-semibold text-night-foreground">{stats.name}</span>
        <span className="shrink-0">{stats.from && stats.to ? formatRange(stats.from, stats.to) : ""}</span>
      </p>
      <div className="my-auto py-[1cqw]">
        <YearRing stats={stats} />
      </div>
      <p className="text-center font-editorial text-[12cqw] leading-none text-[color:var(--star-3)]">{stats.archetype.title}</p>
      <p className="mt-[2cqw] text-center text-[3.4cqw] leading-snug text-night-muted">{stats.archetype.evidence}</p>
      <ul className="mt-[4cqw] grid grid-cols-3 border-t border-white/10 pt-[3cqw] text-center" aria-label="The year in numbers">
        {numbers.map(([value, label]) => (
          <li key={label}>
            <span className="block text-[6cqw] font-semibold leading-none tabular-nums">{value}</span>
            <span className="text-[2.8cqw] text-night-muted">{label}</span>
          </li>
        ))}
      </ul>
      <p className="mt-[4cqw] flex items-center justify-between text-[2.8cqw]">
        <span className="inline-flex items-center gap-[1.4cqw] font-semibold" style={{ color: "var(--tier)" }}>
          <span className="dev-card-gem" aria-hidden="true" />
          {card.rarity.label}
        </span>
        <span className="font-mono text-night-muted">{card.cardId}</span>
      </p>
    </div>
  );
}
