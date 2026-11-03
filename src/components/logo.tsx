import Link from "next/link";
import { cn } from "@/lib/utils";

/** The mark: a 3×3 contribution grid with a pulse running through it. */
export function LogoMark({ className }: { className?: string }) {
  const cells = [0, 1, 2].flatMap((row) => [0, 1, 2].map((col) => ({ row, col })));
  const level = ["var(--contrib-2)", "var(--contrib-4)", "var(--contrib-1)", "var(--contrib-3)", "var(--contrib-4)", "var(--contrib-2)", "var(--contrib-1)", "var(--contrib-3)", "var(--contrib-4)"];
  return (
    <svg aria-hidden="true" viewBox="0 0 32 32" className={cn("size-7", className)}>
      <rect width="32" height="32" rx="8" fill="var(--night)" stroke="var(--night-border)" />
      {cells.map(({ row, col }, index) => (
        <rect key={index} x={6 + col * 7.3} y={6 + row * 7.3} width="5.6" height="5.6" rx="1.4" fill={level[index]} opacity={0.9} />
      ))}
      <path d="M3 17h6l2.5-6 4 11 3-8 1.5 3H29" fill="none" stroke="var(--night-foreground)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo({ compact = false, className }: { compact?: boolean; className?: string }) {
  return (
    <Link href="/" className={cn("group inline-flex items-center gap-2.5 rounded-md", className)} aria-label={compact ? "DevPulse AI home" : undefined}>
      <LogoMark className="transition-transform duration-300 group-hover:rotate-[-6deg] group-hover:scale-105" />
      {!compact && (
        <span className="whitespace-nowrap text-[15px] font-semibold tracking-tight">
          DevPulse <span className="font-mono text-[13px] font-medium text-primary">AI</span>
        </span>
      )}
    </Link>
  );
}
