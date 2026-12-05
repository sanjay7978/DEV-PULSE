"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

/** Code that navigates with `router.push` calls this so the progress bar shows too. */
export const NAVIGATION_START_EVENT = "devpulse:navigation-start";
export const startNavigation = () => window.dispatchEvent(new Event(NAVIGATION_START_EVENT));

/** Gives up if a navigation never lands (an error page, a cancelled click). */
const GIVE_UP_MS = 12_000;

function isPageLink(event: MouseEvent): boolean {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
  const link = (event.target as Element | null)?.closest?.("a[href]");
  if (!(link instanceof HTMLAnchorElement) || link.target === "_blank" || link.hasAttribute("download")) return false;
  const url = new URL(link.href, window.location.href);
  if (url.origin !== window.location.origin || url.pathname.startsWith("/api/")) return false;
  // Same page with only a different hash: no navigation.
  return url.pathname !== window.location.pathname || url.search !== window.location.search;
}

/**
 * A hairline at the top of the window from the moment a page link is clicked
 * until the next page is on screen. Pages render on the server (no
 * loading.tsx: streaming would hide content without JavaScript), so this is
 * the instant feedback. Mounted once in the root layout, inside <Suspense>
 * (it reads the search params).
 */
export function NavigationProgress() {
  const pathname = usePathname();
  const search = useSearchParams()?.toString();
  const [active, setActive] = useState(false);

  useEffect(() => setActive(false), [pathname, search]);

  useEffect(() => {
    const start = () => setActive(true);
    const stop = () => setActive(false);
    const onClick = (event: MouseEvent) => {
      if (isPageLink(event)) start();
    };
    document.addEventListener("click", onClick);
    window.addEventListener(NAVIGATION_START_EVENT, start);
    // Back/forward cache restores the page as it was.
    window.addEventListener("pageshow", stop);
    return () => {
      window.removeEventListener("pageshow", stop);
      document.removeEventListener("click", onClick);
      window.removeEventListener(NAVIGATION_START_EVENT, start);
    };
  }, []);

  useEffect(() => {
    if (!active) return;
    const timer = window.setTimeout(() => setActive(false), GIVE_UP_MS);
    return () => window.clearTimeout(timer);
  }, [active]);

  if (!active) return null;
  return (
    <div data-print-hide data-testid="navigation-progress" className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-0.5">
      <div className="nav-progress h-full bg-primary" />
      <span className="sr-only" role="status">
        Loading page…
      </span>
    </div>
  );
}
