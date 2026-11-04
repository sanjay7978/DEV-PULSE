import type { SessionUser } from "@/lib/auth";
import { listHistory } from "@/lib/history";
import { cn } from "@/lib/utils";
import { SiteFooter } from "@/components/site-header";
import { FeatureLauncher } from "./feature-launcher";
import { MobileNav } from "./mobile-nav";
import { ScrollProgress } from "./scroll-progress";
import { Sidebar } from "./sidebar";
import { TopBar } from "./top-bar";
import type { RecentItem } from "./types";

interface AppShellProps {
  user: SessionUser | null;
  children: React.ReactNode;
  /** Classes for <main>. `contained` (the default) adds the page container. */
  mainClassName?: string;
  contained?: boolean;
}

/**
 * The one frame around every page: the sidebar (signed in) or a floating bar
 * (signed out), the mobile tab bar, the feature launcher and the footer. Every
 * feature is reachable from here.
 */
export async function AppShell({ user, children, mainClassName, contained = true }: AppShellProps) {
  const recent: RecentItem[] = user
    ? (await listHistory(user.userId, 5).catch(() => [])).map((entry) => ({ username: entry.username, avatarUrl: entry.avatarUrl, score: entry.score }))
    : [];
  const shellUser = user ? { name: user.name, avatar: user.avatar } : null;

  return (
    <div className="relative min-h-dvh">
      {/* The canvas: aurora + dot grid, behind everything. */}
      <div aria-hidden="true" data-print-hide className="pointer-events-none fixed inset-0 -z-10">
        <div className="aurora absolute inset-0" />
        <div className="dot-grid absolute inset-0 opacity-60" />
      </div>
      <ScrollProgress />
      {shellUser && <Sidebar user={shellUser} recent={recent} />}
      <div data-shell-content className={cn("flex min-h-dvh flex-col pb-16 transition-[padding] duration-300 ease-[cubic-bezier(.22,1,.36,1)] lg:pb-0", shellUser && "lg:pl-[var(--sidebar-w)] lg:[--sidebar-offset:calc(var(--sidebar-w)/2)]")}>
        <TopBar user={shellUser} />
        <main id="main" className={cn("flex-1", contained && "mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-12", mainClassName)}>
          {children}
        </main>
        <SiteFooter />
      </div>
      <MobileNav signedIn={Boolean(shellUser)} />
      <FeatureLauncher signedIn={Boolean(shellUser)} />
    </div>
  );
}
