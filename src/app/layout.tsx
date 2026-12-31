import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Instrument_Serif } from "next/font/google";
import { BackToTop } from "@/components/back-to-top";
import { CommandPalette } from "@/components/command-palette";
import { Toaster } from "@/components/ui/toast";
import { Suspense } from "react";
import { HYDRATION_GUARD } from "@/lib/hydration-guard";
import { NavigationProgress } from "@/components/shell/navigation-progress";
import "./globals.css";

const geist = Geist({ subsets: ["latin"], variable: "--font-geist", display: "swap" });
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono", display: "swap" });
const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-instrument-serif",
  display: "swap",
});

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "https://dev-pulse-alpha-nine.vercel.app";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: "DevPulse AI — Evidence-based GitHub developer reports", template: "%s · DevPulse AI" },
  description:
    "Turn a public GitHub profile into a recruiter-ready report: a deterministic 0–100 score with evidence for every point, code-backed skills, and AI insights that cite real repositories.",
  openGraph: { siteName: "DevPulse AI", type: "website" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#0d1117" },
    { media: "(prefers-color-scheme: dark)", color: "#0d1117" },
  ],
};

// Runs before first paint so the page never flashes the wrong theme.
// Dark is the default; a saved choice wins. The sidebar's collapsed state is restored the same way.
const themeScript = `(function(){var h=document.documentElement;try{var t=localStorage.getItem("theme");h.classList.toggle("dark",t?t==="dark":true);if(localStorage.getItem("sidebar")==="collapsed")h.dataset.sidebar="collapsed"}catch(e){h.classList.add("dark")}})()`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning className={`dark ${geist.variable} ${geistMono.variable} ${instrumentSerif.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        {/* Must run before the page data that Next.js puts at the end of <body>. */}
        <script dangerouslySetInnerHTML={{ __html: HYDRATION_GUARD }} />
      </head>
      <body>
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-card focus:px-4 focus:py-2 focus:text-sm focus:shadow"
        >
          Skip to content
        </a>
        {children}
        <CommandPalette />
        <Suspense fallback={null}>
          <NavigationProgress />
        </Suspense>
        <Toaster />
        <BackToTop />
      </body>
    </html>
  );
}
