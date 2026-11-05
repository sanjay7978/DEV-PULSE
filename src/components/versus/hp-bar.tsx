import { cn } from "@/lib/utils";

/**
 * A fighter's health bar. Hook-free: `hp` is whatever the arena's clock says,
 * so the bar drains as a pure function of time. `hit` (0–1) flashes it red.
 */
export function HpBar({ name, username, hp, hit, side, winner }: { name: string; username: string; hp: number; hit: number; side: 0 | 1; winner: boolean }) {
  const level = hp > 55 ? "var(--contrib-4)" : hp > 25 ? "var(--warning)" : "var(--danger)";
  return (
    <div className={cn("min-w-0", side === 1 && "text-right")} data-testid={`hp-${side}`}>
      <div className={cn("flex items-baseline gap-2", side === 1 && "flex-row-reverse")}>
        <p className="truncate text-sm font-semibold sm:text-base">{name}</p>
        <p className="hidden truncate font-mono text-xs text-subtle-foreground sm:block">@{username}</p>
        {winner && <span className="rounded bg-primary-soft px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-primary">Winner</span>}
      </div>
      <div
        className="relative mt-2 h-3 overflow-hidden rounded-full border border-border bg-muted"
        role="meter"
        aria-label={`@${username} health`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(hp)}
      >
        <div
          className={cn("absolute inset-y-0 rounded-full", side === 0 ? "left-0" : "right-0")}
          style={{
            width: `${hp}%`,
            background: level,
            boxShadow: `0 0 12px ${level}`,
          }}
        />
        {hit > 0 && <div className="absolute inset-0 bg-danger" style={{ opacity: hit * 0.55 }} aria-hidden="true" />}
      </div>
      <p className="mt-1 font-mono text-xs tabular-nums text-muted-foreground">{Math.round(hp)} HP</p>
    </div>
  );
}
