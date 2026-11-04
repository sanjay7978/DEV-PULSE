import { CircleCheck, Sparkles, Star, Zap } from "lucide-react";
import Image from "next/image";
import { LogoMark } from "@/components/logo";
import { ConstellationMap, starColor } from "@/components/report/constellation/constellation-map";
import type { Constellation } from "@/lib/constellation";
import type { DevCard, RarityTier } from "@/lib/dev-card";
import { cn } from "@/lib/utils";

/** Each tier's colour, from the star palette. */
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

/**
 * The front of the trading card. Hook-free markup: it renders on the server,
 * without JavaScript, and inside the reveal. Sizes are in container units, so
 * the same card works at any width.
 */
export function DevCardFace({ card, sky, id }: { card: DevCard; sky: Constellation; id: string }) {
  const typeColor = card.type ? starColor(card.type.color) : "var(--star-other)";
  return (
    <div className="dev-card-face" data-testid="dev-card" data-tier={card.rarity.tier}>
      {/* Header: name, handle, score. */}
      <div className="flex items-start gap-[3cqw]">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[6.4cqw] font-bold leading-tight tracking-tight" data-testid="dev-card-name">
            {card.name}
          </p>
          <p className="truncate font-mono text-[3.4cqw] text-night-muted">@{card.username}</p>
        </div>
        <div className="dev-card-orb" aria-label={`Score ${card.score} out of 100`}>
          <span className="text-[7cqw] font-bold leading-none tabular-nums" data-testid="dev-card-score">
            {card.score}
          </span>
          <span className="text-[2.4cqw] font-semibold uppercase tracking-wider opacity-70">score</span>
        </div>
      </div>

      {/* Type and class. */}
      <p className="mt-[2cqw] flex flex-wrap items-center gap-x-[2cqw] gap-y-[1cqw] text-[3.2cqw] font-semibold">
        {card.type && (
          <span className="inline-flex items-center gap-[1.2cqw] rounded-full border px-[2cqw] py-[0.6cqw]" style={{ borderColor: typeColor, color: typeColor }}>
            <span className="size-[2.2cqw] rounded-full" style={{ background: typeColor }} />
            {card.type.language}
          </span>
        )}
        <span className="text-night-foreground">{card.role}</span>
        <span className="text-night-muted">·</span>
        <span className="truncate text-night-muted">{card.archetype}</span>
      </p>

      {/* Art: the developer's own constellation. */}
      <div className="dev-card-art">
        <ConstellationMap constellation={sky} id={id} animate={false} labels={false} className="h-full w-full object-cover" />
        <Image src={card.avatarUrl} alt="" width={96} height={96} className="dev-card-avatar" />
      </div>

      {/* Stats. */}
      <ul className="mt-[3cqw] grid grid-cols-1 gap-[1.4cqw]" aria-label="Stats">
        {card.stats.map((stat) => (
          <li key={stat.id} className="flex items-center gap-[2cqw] text-[3cqw]" title={stat.label}>
            <span className="w-[8cqw] font-mono font-bold text-night-muted">{stat.short}</span>
            <span className="h-[1.6cqw] flex-1 overflow-hidden rounded-full bg-white/10">
              <span className="block h-full rounded-full" style={{ width: `${stat.value}%`, background: "var(--tier)" }} />
            </span>
            <span className="w-[6cqw] text-right font-mono font-bold tabular-nums">{stat.value}</span>
          </li>
        ))}
      </ul>

      {/* Abilities and the signature project. */}
      <ul className="mt-[3cqw] space-y-[1.2cqw] border-t border-white/10 pt-[2.4cqw] text-[3.1cqw]">
        {card.abilities.map((ability) => (
          <li key={ability.name} className="flex items-center gap-[1.6cqw]">
            <Zap aria-hidden="true" className="size-[3.4cqw] shrink-0" style={{ color: "var(--tier)" }} />
            <span className="truncate font-semibold">{ability.name}</span>
            <span className="ml-auto shrink-0 font-mono text-night-muted">
              in {ability.repos} repo{ability.repos === 1 ? "" : "s"}
            </span>
          </li>
        ))}
        {card.signature && (
          <li className="flex items-center gap-[1.6cqw]">
            <Star aria-hidden="true" className="size-[3.4cqw] shrink-0" style={{ color: "var(--tier)" }} />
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
      <div className="mt-auto flex items-end justify-between gap-[2cqw] pt-[2.4cqw] text-[2.6cqw]">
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

/** The back of the card, seen while it flips in. */
export function DevCardBack() {
  return (
    <div className="dev-card-back" aria-hidden="true">
      <div className="grid size-full place-items-center">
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

/** A static card (no tilt): the server-rendered fallback and the landing preview. */
export function StaticDevCard({ card, sky, id, className }: { card: DevCard; sky: Constellation; id: string; className?: string }) {
  return (
    <div className={cn("dev-card", className)} style={cardStyle(card.rarity.tier)}>
      <div className="dev-card-frame">
        <DevCardFace card={card} sky={sky} id={id} />
        <span className="holo-foil" aria-hidden="true" />
      </div>
    </div>
  );
}
