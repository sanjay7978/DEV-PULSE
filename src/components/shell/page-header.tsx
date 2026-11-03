import type { FeatureIcon } from "@/lib/features";
import { FEATURE_TINTS, FeatureGlyph } from "./feature-icons";

/** The top of every tool page: icon, a repo-style path, the title and one line on what it does. */
export function PageHeader({ icon, path, title, children, actions }: { icon: FeatureIcon; path: string; title: string; children?: React.ReactNode; actions?: React.ReactNode }) {
  const tint = FEATURE_TINTS[icon];
  return (
    <div data-print-hide className="relative mb-8 border-b border-border pb-8">
      <div aria-hidden="true" className="pointer-events-none absolute -left-24 -top-24 size-72 rounded-full opacity-20 blur-3xl" style={{ background: tint }} />
      <div className="relative flex flex-wrap items-start gap-4">
        <FeatureGlyph icon={icon} className="rise-in size-12 rounded-xl" iconClassName="size-5" />
        <div className="min-w-0 flex-1">
          <p className="rise-in font-mono text-xs text-subtle-foreground [animation-delay:60ms]">{path}</p>
          <h1 className="rise-in mt-1 text-3xl font-semibold tracking-tight [animation-delay:100ms] sm:text-4xl">{title}</h1>
          {children && <p className="rise-in mt-2 max-w-2xl text-pretty text-muted-foreground [animation-delay:140ms]">{children}</p>}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </div>
    </div>
  );
}
