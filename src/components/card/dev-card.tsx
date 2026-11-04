import { CircleCheck, RefreshCw, Sparkles, Star, Zap } from "lucide-react";
import Image from "next/image";
import { LogoMark } from "@/components/logo";
import { ConstellationMap, starColor } from "@/components/report/constellation/constellation-map";
import type { Constellation } from "@/lib/constellation";
import type { DevCard, RarityTier } from "@/lib/dev-card";
import { cn } from "@/lib/utils";

/** Each tier's main colour, from the star palette (frames add their own metallic stops in globals.css). */
export const TIER_COLORS: Record<RarityTier, string> = {
  common: "var(--star-other)",
  uncommon: "var(--star-1)",
  rare: "var(--star-2)",
  epic: "var(--star-5)",
  legendary: "var(--star-3)",
};

/** How strong the holo foil is per tier. */
const FOIL: Record<RarityTier, number> = { common: 0.18, uncommon: 0.28, rare: 0.4, epic: 0.55, legendary: 0.75 };

export function cardStyle(tier: RarityTier): React.CSSProperties {
  return { "--tier": TIER_COLORS[tier], "--foil": FOIL[tier] } as React.CSSProperties;
}

/** The last weeks of the real calendar, GitHub-shaded. */
function CalendarStrip({ weeks }: { weeks: NonNullable<DevCard["calendar"]> }) {
  return (
    <div className="flex gap-[0.45cqw]" aria-hidden="true">
      {weeks.map((week, column) => (
        <div key={column} className="flex flex-col gap-[0.45cqw]">
          {week.map((level, row) => (
            <span
              key={row}
              className="size-[1.55cqw] rounded-[0.3cqw]"
              style={{ background: level === 0 ? "rgb(255 255 255 / 0.07)" : `var(--contrib-${level})` }}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

/**
 * The front of the trading card. Hook-free markup: it renders on the server,
 * without JavaScript, and inside the reveal. Sizes are in container units, so
 * the same card works at any width.
 */
export function DevCardFace({ card, sky, id }: { card: DevCard; sky: Constellation; id: string }) {
  return (
    <div className="dev-card-face" data-testid="dev-card" data-tier={card.rarity.tier}>
      {/* Header: name, handle and class, score. */}
      <div className="flex items-start gap-[3cqw]">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[6.6cqw] font-bold leading-tight tracking-tight" data-testid="dev-card-name">
            {card.name}
          </p>
          <p className="truncate text-[3.2cqw] text-night-muted">
            <span className="font-mono">@{card.username}</span> · <span className="font-semibold text-night-foreground">{card.role}</span>
          </p>
        </div>
        <div className="dev-card-orb" aria-label={`Score ${card.score} out of 100`}>
          <span className="text-[7cqw] font-bold leading-none tabular-nums" data-testid="dev-card-score">
            {card.score}
          </span>
          <span className="text-[2.2cqw] font-semibold uppercase tracking-wider opacity-70">score</span>
        </div>
      </div>

      {/* Types: the top languages. */}
      <ul className="mt-[2cqw] flex flex-wrap gap-[1.4cqw] text-[2.9cqw] font-semibold" aria-label="Top languages">
        {card.types.map((type) => {
          const color = starColor(type.color);
          return (
            <li key={type.language} className="inline-flex items-center gap-[1cqw] rounded-full border px-[1.8cqw] py-[0.4cqw]" style={{ borderColor: color, color }}>
              <span className="size-[1.8cqw] rounded-full" style={{ background: color }} />
              {type.language}
              <span className="font-mono font-normal opacity-70">{type.share}%</span>
            </li>
          );
        })}
      </ul>

      {/* Art: the developer's own constellation, with the archetype as a ribbon. */}
      <div className="dev-card-art">
        <ConstellationMap constellation={sky} id={id} animate={false} labels={false} className="h-full w-full" />
        <span className="dev-card-ribbon">{card.archetype}</span>
        <Image src={card.avatarUrl} alt="" width={96} height={96} className="dev-card-avatar" />
      </div>

      {/* The real calendar, last half year. */}
      {card.calendar && (
        <div className="mt-[2.2cqw] flex items-center gap-[2.4cqw]">
          <CalendarStrip weeks={card.calendar} />
          <p className="min-w-0 text-[2.7cqw] leading-snug text-night-muted">
            <span className="block font-semibold text-night-foreground">{card.back.contributions} contributions</span>
            {card.back.longestStreak ? `${card.back.longestStreak}-day best streak` : "in the last year"}
          </p>
        </div>
      )}

      {/* Stats. */}
      <ul className="mt-[2.4cqw] grid grid-cols-1 gap-[1.2cqw]" aria-label="Stats">
        {card.stats.map((stat) => (
          <li key={stat.id} className="flex items-center gap-[2cqw] text-[2.9cqw]" title={stat.label}>
            <span className="w-[17cqw] font-semibold text-night-muted">{stat.short}</span>
            <span className="h-[1.5cqw] flex-1 overflow-hidden rounded-full bg-white/10">
              <span className="dev-card-bar block h-full rounded-full" style={{ width: `${stat.value}%` }} />
            </span>
            <span className="w-[6cqw] text-right font-mono font-bold tabular-nums">{stat.value}</span>
          </li>
        ))}
      </ul>

      {/* Abilities and the signature project. */}
      <ul className="mt-[2.4cqw] space-y-[1cqw] border-t border-white/10 pt-[2cqw] text-[3cqw]">
        {card.abilities.map((ability) => (
          <li key={ability.name} className="flex items-center gap-[1.6cqw]">
            <Zap aria-hidden="true" className="size-[3.3cqw] shrink-0" style={{ color: "var(--tier)" }} />
            <span className="truncate font-semibold">{ability.name}</span>
            <span className="ml-auto shrink-0 font-mono text-night-muted">
              in {ability.repos} repo{ability.repos === 1 ? "" : "s"}
            </span>
          </li>
        ))}
        {card.signature && (
          <li className="flex items-center gap-[1.6cqw]">
            <Star aria-hidden="true" className="size-[3.3cqw] shrink-0" style={{ color: "var(--tier)" }} />
            <span className="truncate font-mono">{card.signature.name}</span>
            <span className="ml-auto flex shrink-0 items-center gap-[1cqw] text-night-muted">
              {card.signature.tests && <CircleCheck aria-label="tests" className="size-[3cqw] text-[var(--star-1)]" />}
              {card.signature.ci && <CircleCheck aria-label="CI" className="size-[3cqw] text-[var(--star-2)]" />}
              <span className="font-mono">{card.signature.commits} commits</span>
            </span>
          </li>
        )}
      </ul>

      {/* Footer: rarity and the card's id. */}
      <div className="mt-auto flex items-end justify-between gap-[2cqw] pt-[2cqw] text-[2.6cqw]">
        <span className="inline-flex items-center gap-[1.4cqw] font-bold uppercase tracking-wider" style={{ color: "var(--tier)" }} title={card.rarity.reason}>
          <span className="dev-card-gem" aria-hidden="true" />
          <span data-testid="dev-card-rarity">{card.rarity.label}</span>
        </span>
        <span className="text-right font-mono text-night-muted">
          Card ID {card.cardId} · {card.year}
        </span>
      </div>
    </div>
  );
}

/** The plain back, seen while the card spins out of the pack. */
export function DevCardBack() {
  return (
    <div className="dev-card-back" aria-hidden="true">
      <div className="grid flex-1 place-items-center">
        <div className="flex flex-col items-center gap-[3cqw]">
          <LogoMark className="size-[24cqw]" />
          <p className="text-[6cqw] font-bold tracking-tight">DevPulse</p>
          <p className="inline-flex items-center gap-[1.4cqw] font-mono text-[3cqw] text-night-muted">
            <Sparkles className="size-[3cqw]" /> developer card
          </p>
        </div>
      </div>
    </div>
  );
}

/** The back you flip to: the rarity explained and the numbers behind the card. */
export function DevCardStatsBack({ card }: { card: DevCard }) {
  const facts: Array<[string, string]> = [
    ["Contributions, last year", card.back.contributions.toLocaleString("en-US")],
    ["Active days", String(card.back.activeDays)],
    ["Best streak", card.back.longestStreak ? `${card.back.longestStreak} days` : "—"],
    ["Original repos", String(card.back.originalRepos)],
    ["Repos with tests + CI", String(card.back.practiceRepos)],
    ["Achievements", `${card.back.points} / ${card.back.maxPoints} pts`],
  ];
  return (
    <div className="dev-card-back" data-testid="dev-card-back">
      <div className="flex items-center justify-between">
        <p className="text-[4.6cqw] font-bold tracking-tight">{card.name}</p>
        <LogoMark className="size-[8cqw]" />
      </div>
      <div className="mt-[3cqw] rounded-[2.4cqw] border border-white/10 p-[3cqw]" style={{ background: "color-mix(in oklab, var(--tier) 14%, transparent)" }}>
        <p className="inline-flex items-center gap-[1.6cqw] text-[4cqw] font-bold uppercase tracking-wider" style={{ color: "var(--tier)" }}>
          <span className="dev-card-gem" aria-hidden="true" />
          {card.rarity.label}
        </p>
        <p className="mt-[1cqw] text-[2.9cqw] leading-snug text-night-muted">{card.rarity.reason}.</p>
      </div>
      <dl className="mt-[3cqw] divide-y divide-white/10 text-[3cqw]">
        {facts.map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between py-[1.4cqw]">
            <dt className="text-night-muted">{label}</dt>
            <dd className="font-mono font-bold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <ul className="mt-[2.4cqw] space-y-[1.2cqw]" aria-label="Languages">
        {card.types.map((type) => (
          <li key={type.language} className="text-[2.8cqw]">
            <div className="flex justify-between">
              <span>{type.language}</span>
              <span className="font-mono text-night-muted">{type.share}%</span>
            </div>
            <div className="mt-[0.6cqw] h-[1.2cqw] overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full" style={{ width: `${type.share}%`, background: starColor(type.color) }} />
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-auto flex items-center justify-between pt-[2cqw] font-mono text-[2.5cqw] text-night-muted">
        <span>
          Scoring v{card.scoringVersion} · {card.cardId}
        </span>
        <span className="inline-flex items-center gap-[1cqw]">
          <RefreshCw aria-hidden="true" className="size-[2.6cqw]" /> flip
        </span>
      </p>
    </div>
  );
}

/** A static card (no tilt): the server-rendered fallback and the landing preview. */
export function StaticDevCard({ card, sky, id, className }: { card: DevCard; sky: Constellation; id: string; className?: string }) {
  return (
    <div className={cn("dev-card w-full", className)} style={cardStyle(card.rarity.tier)} data-tier={card.rarity.tier}>
      <div className="dev-card-frame">
        <DevCardFace card={card} sky={sky} id={id} />
        <span className="holo-foil" aria-hidden="true" />
      </div>
    </div>
  );
}
