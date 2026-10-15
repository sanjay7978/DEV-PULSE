import { cn } from "@/lib/utils";

/** Neutral bands: they describe how much public evidence exists, not a person's worth. */
export function scoreBand(score: number): string {
  if (score >= 75) return "Strong public evidence";
  if (score >= 50) return "Solid public evidence";
  if (score >= 25) return "Developing public evidence";
  return "Limited public evidence";
}

const RADIUS = 52;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
// A 270° arc, open at the bottom.
const ARC = CIRCUMFERENCE * 0.75;

export function ScoreGauge({ score, size = 168, className }: { score: number; size?: number; className?: string }) {
  const clamped = Math.max(0, Math.min(100, score));
  const filled = (clamped / 100) * ARC;

  return (
    <div
      role="meter"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={clamped}
      aria-valuetext={`${clamped} out of 100: ${scoreBand(clamped)}`}
      aria-label="Developer Intelligence Score"
      className={cn("relative inline-grid place-items-center", className)}
      style={{ width: size, height: size }}
    >
      <svg viewBox="0 0 120 120" className="absolute inset-0 size-full -rotate-[225deg]" aria-hidden="true">
        <circle cx="60" cy="60" r={RADIUS} fill="none" stroke="var(--muted)" strokeWidth="8" strokeLinecap="round" strokeDasharray={`${ARC} ${CIRCUMFERENCE}`} />
        <circle
          cx="60"
          cy="60"
          r={RADIUS}
          fill="none"
          stroke="var(--primary)"
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={`${filled} ${CIRCUMFERENCE}`}
          className="transition-[stroke-dasharray] duration-700 ease-out"
        />
      </svg>
      <div className="text-center" aria-hidden="true">
        <div className="font-display text-6xl leading-none tabular-nums">{clamped}</div>
        <div className="mt-1 font-mono text-[11px] uppercase tracking-widest text-subtle-foreground">of 100</div>
      </div>
    </div>
  );
}
