import Link from "next/link";
import { LogoMark } from "@/components/logo";

const LINKS = [
  { href: "/trust", label: "Trust" },
  { href: "/#features", label: "Features" },
  { href: "/#sample", label: "Sample report" },
];

/** The footer every page shares (rendered by AppShell). */
export function SiteFooter() {
  return (
    <footer data-print-hide className="mt-16 border-t border-border">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-8 text-xs text-subtle-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="flex items-center gap-3">
          <LogoMark className="size-6" />
          <p>
            © DevPulse AI · Evidence-based reports from public GitHub data. Built by{" "}
            <a href="https://github.com/sanjay7978" className="text-muted-foreground hover:text-accent hover:underline">
              R Sanjay
            </a>
            .
          </p>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap items-center gap-x-5 gap-y-2">
          {LINKS.map((link) => (
            <Link key={link.href} href={link.href} className="hover:text-accent hover:underline">
              {link.label}
            </Link>
          ))}
          <a href="https://github.com/sanjay7978/DEV-PULSE" className="hover:text-accent hover:underline">
            Source
          </a>
        </nav>
      </div>
    </footer>
  );
}
