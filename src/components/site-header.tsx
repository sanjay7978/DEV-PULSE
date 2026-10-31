import Link from "next/link";
import { CommandPaletteButton } from "@/components/command-palette";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";

/** Top bar. `signedIn` switches the auth controls; the page decides it from the session. */
export function SiteHeader({ signedIn }: { signedIn: boolean }) {
  return (
    <header data-print-hide className="sticky top-0 z-40 border-b border-border bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Logo />
        <nav aria-label="Main" className="flex items-center gap-2">
          <CommandPaletteButton />
          <ThemeToggle />
          {signedIn ? (
            <>
              <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
                <Link href="/dashboard">Dashboard</Link>
              </Button>
              <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
                <Link href="/compare">Compare</Link>
              </Button>
              <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
                <Link href="/shortlist">Shortlist</Link>
              </Button>
              <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
                <Link href="/resume-check">Resume check</Link>
              </Button>
              <Button asChild variant="ghost" size="sm" className="hidden lg:inline-flex">
                <Link href="/roadmap">Roadmaps</Link>
              </Button>
              <form action="/api/auth/logout" method="post">
                <Button type="submit" variant="outline" size="sm">
                  Log out
                </Button>
              </form>
            </>
          ) : (
            <Button asChild size="sm">
              <a href="/api/auth/login">Sign in</a>
            </Button>
          )}
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer data-print-hide className="border-t border-border">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-2 px-4 py-8 text-xs text-subtle-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p>DevPulse AI · Automated assessments of public GitHub data.</p>
        <p>
          Built by{" "}
          <a href="https://github.com/sanjay7978" className="underline underline-offset-2 hover:text-foreground">
            R Sanjay
          </a>{" "}
          ·{" "}
          <a href="https://github.com/sanjay7978/DEV-PULSE" className="underline underline-offset-2 hover:text-foreground">
            Source
          </a>{" "}
          ·{" "}
          <Link href="/trust" className="underline underline-offset-2 hover:text-foreground">
            Trust
          </Link>
        </p>
      </div>
    </footer>
  );
}
