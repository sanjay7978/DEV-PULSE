import { Flame, PartyPopper } from "lucide-react";
import type { RoastLine, RoastMode } from "@/lib/roast";
import { cn } from "@/lib/utils";

export const MODE_STYLE: Record<RoastMode, { label: string; tint: string; Icon: typeof Flame }> = {
  roast: { label: "Roast", tint: "var(--star-4)", Icon: Flame },
  toast: { label: "Toast", tint: "var(--star-3)", Icon: PartyPopper },
};

/** The line as a quote on the night sky, hook-free for the share page and print. */
export function QuoteCard({ line, username, className, children }: { line: RoastLine; username: string; className?: string; children?: React.ReactNode }) {
  const { label, tint, Icon } = MODE_STYLE[line.mode];
  return (
    <figure className={cn("relative overflow-hidden rounded-2xl border border-border bg-night px-6 py-8 text-night-foreground sm:px-10 sm:py-12", className)} data-testid="roast-quote" data-mode={line.mode}>
      <div aria-hidden="true" className="pointer-events-none absolute -top-32 left-1/2 size-[34rem] -translate-x-1/2 rounded-full opacity-30 blur-3xl" style={{ background: `radial-gradient(circle, ${tint}, transparent 65%)` }} />
      <p className="relative flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.2em]" style={{ color: tint }}>
        <Icon aria-hidden="true" className="size-4" />
        {label} · @{username}
      </p>
      <blockquote className="relative mt-4 text-balance text-2xl font-semibold leading-snug tracking-tight sm:text-4xl">“{line.text}”</blockquote>
      <figcaption className="relative mt-6 border-t border-white/10 pt-4 text-sm text-night-foreground/75">
        <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-night-foreground/50">The receipts</span>
        <span className="mt-1 block" data-testid="roast-receipt">
          {line.receipt}
        </span>
        {children}
      </figcaption>
    </figure>
  );
}
