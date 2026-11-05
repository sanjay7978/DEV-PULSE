import type { FeatureIcon } from "@/lib/features";
import { FeatureGlyph } from "./feature-icons";

/** The top of every tool page: icon, a repo-style path, the title and one line on what it does. */
export function PageHeader({ icon, path, title, children, actions }: { icon: FeatureIcon; path: string; title: string; children?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div data-print-hide className="relative mb-8 border-b border-border pb-8">
      <div className="relative flex flex-wrap items-start gap-4">
        <FeatureGlyph icon={icon} className="size-11 rounded-lg" iconClassName="size-5" />
        <div className="min-w-0 flex-1">
          <p className="font-mono text-xs text-subtle-foreground">{path}</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
          {children && <p className="mt-2 max-w-2xl text-pretty text-muted-foreground">{children}</p>}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </div>
    </div>
  );
}
