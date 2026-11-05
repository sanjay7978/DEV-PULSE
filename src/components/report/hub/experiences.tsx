"use client";

import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { FEATURE_ICONS, FEATURE_TINTS } from "@/components/shell/feature-icons";
import { openCard } from "@/lib/dev-card";
import type { FeatureIcon } from "@/lib/features";
import { openRoast } from "@/lib/roast";
import { openSymphony } from "@/lib/symphony";
import { openWrapped } from "@/lib/wrapped";

interface Experience {
  id: string;
  icon: FeatureIcon;
  title: string;
  hint: string;
  testId: string;
  run?: () => void;
  href?: string;
}

/**
 * The report's playful side in one place: five matching tiles under the hero
 * (Wrapped, Symphony, Origin story, Dev card, Roast). Each opens the dialog
 * already mounted by Hub, or the story page. Colour is only on the icon.
 */
export function Experiences({ storyUrl }: { storyUrl: string }) {
  const items: Experience[] = [
    { id: "wrapped", icon: "wrapped", title: "Your year in code", hint: "Wrapped, as a story", testId: "wrapped-button", run: openWrapped },
    { id: "symphony", icon: "symphony", title: "Play my year", hint: "Your calendar as music", testId: "symphony-button", run: openSymphony },
    { id: "story", icon: "story", title: "Origin story", hint: "Every first, on a timeline", testId: "story-button", href: storyUrl },
    { id: "card", icon: "card", title: "Your dev card", hint: "A holographic trading card", testId: "card-button", run: openCard },
    { id: "roast", icon: "roast", title: "Roast me", hint: "Or a toast, with receipts", testId: "roast-button", run: () => openRoast("roast") },
  ];

  return (
    <section aria-label="Experiences" data-print-hide className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:overflow-visible sm:px-0">
      <ul className="grid min-w-[44rem] grid-cols-5 gap-3 sm:min-w-0">
        {items.map((item) => {
          const Icon = FEATURE_ICONS[item.icon];
          const body = (
            <>
              <span className="flex items-center justify-between">
                <span className="grid size-8 place-items-center rounded-md bg-muted" style={{ color: FEATURE_TINTS[item.icon] }}>
                  <Icon aria-hidden="true" className="size-4" />
                </span>
                <ArrowUpRight aria-hidden="true" className="size-4 text-subtle-foreground transition-[transform,color] group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-foreground" />
              </span>
              <span className="mt-3 block text-sm font-semibold">{item.title}</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">{item.hint}</span>
            </>
          );
          const className =
            "group flex h-full w-full flex-col justify-start rounded-lg border border-border bg-card p-3.5 text-left shadow-card transition-colors hover:border-border-strong hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
          return (
            <li key={item.id}>
              {item.href ? (
                <Link href={item.href} className={className} data-testid={item.testId}>
                  {body}
                </Link>
              ) : (
                <button type="button" onClick={item.run} className={className} data-testid={item.testId}>
                  {body}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
