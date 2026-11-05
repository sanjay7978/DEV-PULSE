import { Crown, Equal } from "lucide-react";
import type { Fighter, Round } from "@/lib/versus";
import { cn } from "@/lib/utils";

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const ease = (value: number) => 1 - (1 - clamp(value)) ** 3;

/** When each part of a round shows, as shares of the round's time. */
export const ROUND_BEATS = {
  title: 0.12,
  count: 0.5,
  verdict: 0.55,
  hitStart: 0.6,
  hitEnd: 0.8,
} as const;

function verdictText(round: Round, fighters: [Fighter, Fighter]): string {
  if (round.winner === null) return "Draw";
  const name = `@${fighters[round.winner].username}`;
  return round.decidedBy === "tie-break" ? `${name} on the tie-break (${round.tieBreak})` : `${name} wins the round`;
}

/**
 * One round on the big stage. A pure function of `p` (0–1 through the
 * round): the title lands, both bars and numbers count up, the verdict
 * stamps in, and the evidence lines say why.
 */
export function RoundCard({ round, fighters, p }: { round: Round; fighters: [Fighter, Fighter]; p: number }) {
  const titleIn = ease(p / ROUND_BEATS.title);
  const count = ease((p - ROUND_BEATS.title) / (ROUND_BEATS.count - ROUND_BEATS.title));
  const verdict = ease((p - ROUND_BEATS.verdict) / 0.1);

  return (
    <div className="gh-box relative overflow-hidden p-4 sm:p-5" data-testid="round-stage" data-round={round.id}>
      <div
        style={{
          opacity: titleIn,
          transform: `translateY(${(1 - titleIn) * 10}px)`,
        }}
      >
        <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-subtle-foreground">Round {round.number} of 6</p>
        <h2 className="mt-1 text-xl font-semibold tracking-tight sm:text-2xl">{round.title}</h2>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3">
        {round.sides.map((side, index) => {
          const won = round.winner === index && verdict > 0;
          return (
            <div key={index} className={cn("min-w-0", index === 1 && "text-right")}>
              <p className={cn("font-mono text-2xl font-semibold tabular-nums sm:text-3xl", won ? "text-primary" : "text-foreground")}>{shown(side.display, count)}</p>
              <div className={cn("mt-2 flex h-2 overflow-hidden rounded-full bg-muted", index === 1 && "justify-end")} aria-hidden="true">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${side.share * count * 100}%`,
                    background: won ? "var(--primary)" : "var(--border-strong)",
                    boxShadow: won ? "0 0 10px var(--primary)" : undefined,
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>

      <p
        className={cn("mt-4 flex items-center justify-center gap-2 text-center text-sm font-semibold", round.winner === null ? "text-muted-foreground" : "text-primary")}
        style={{ opacity: verdict, transform: `scale(${1.4 - verdict * 0.4})` }}
        data-testid="round-verdict"
      >
        {round.winner === null ? <Equal aria-hidden="true" className="size-4" /> : <Crown aria-hidden="true" className="size-4" />}
        {verdictText(round, fighters)}
      </p>

      <div className="mt-4 grid gap-2 border-t border-border pt-3 text-xs text-muted-foreground sm:grid-cols-2" style={{ opacity: verdict }}>
        {round.sides.map((side, index) => (
          <p key={index} className={cn(index === 1 && "sm:text-right")}>
            <span className="font-mono text-subtle-foreground">@{fighters[index].username}:</span> {side.evidence}
          </p>
        ))}
      </div>
    </div>
  );
}

/** Counts the leading number of a display string up with `t`, keeping its suffix ("18/25", "212 days"). */
function shown(display: string, t: number): string {
  const match = /^(\d+)(.*)$/.exec(display);
  if (!match || t >= 1) return display;
  return `${Math.round(Number(match[1]) * t)}${match[2]}`;
}

/** A played round as one scoreboard row. */
export function RoundRow({ round, fighters, played }: { round: Round; fighters: [Fighter, Fighter]; played: boolean }) {
  return (
    <li
      className={cn("grid grid-cols-[1fr_auto_1fr] items-center gap-3 px-4 py-2.5 text-sm transition-opacity", !played && "opacity-40")}
      data-testid="round-row"
      data-played={played}
    >
      <span className={cn("truncate font-mono tabular-nums", played && round.winner === 0 ? "font-semibold text-primary" : "text-muted-foreground")}>
        {played ? round.sides[0].display : "·"}
      </span>
      <span className="text-center">
        <span className="font-mono text-[10px] text-subtle-foreground">R{round.number}</span> <span className="font-medium">{round.title}</span>
        {played && <span className="sr-only">: {round.winner === null ? "draw" : `@${fighters[round.winner].username}`}</span>}
      </span>
      <span className={cn("truncate text-right font-mono tabular-nums", played && round.winner === 1 ? "font-semibold text-primary" : "text-muted-foreground")}>
        {played ? round.sides[1].display : "·"}
      </span>
    </li>
  );
}
