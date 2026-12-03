"use client";

import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { FEATURE_PREVIEWS } from "@/components/features/feature-previews";
import { FEATURE_ICONS, FEATURE_TINTS } from "@/components/shell/feature-icons";
import { runReportAction } from "@/components/shell/run-feature";
import { openCard } from "@/lib/dev-card";
import { FEATURES, type FeatureIcon } from "@/lib/features";
import { openRoast } from "@/lib/roast";
import { openSymphony } from "@/lib/symphony";
import { openWrapped } from "@/lib/wrapped";

interface ShowcaseItem {
  id: string;
  icon: FeatureIcon;
  title: string;
  testId: string;
  run?: () => void;
  href?: string;
  /** A secondary link under the help line. */
  also?: { label: string; href: string; testId: string };
}

const help = (id: string, fallback: string) => FEATURES.find((feature) => feature.id === id)?.description ?? fallback;

/** The card ids that are not feature ids ("battle") borrow the compare schematic. */
const defaultPreview = (id: string): React.ReactNode => FEATURE_PREVIEWS[id === "battle" ? "compare" : id]?.();

/**
 * Share → Showcase: one card per shareable experience. Each opens the dialog
 * already mounted by Hub (or a page). `previews` reserves a slot for a small
 * picture of each feature, by card id.
 */
export function Showcase({ username, shareable, storyUrl, previews }: { username: string; shareable: boolean; storyUrl: string; previews?: Partial<Record<string, React.ReactNode>> }) {
  const items: ShowcaseItem[] = [
    { id: "year", icon: "wrapped", title: "Year in code", testId: "wrapped-button", run: openWrapped, also: { label: "Every year", href: storyUrl, testId: "story-button" } },
    { id: "symphony", icon: "symphony", title: "Code symphony", testId: "symphony-button", run: openSymphony },
    { id: "card", icon: "card", title: "Developer card", testId: "card-button", run: openCard },
    { id: "roast", icon: "roast", title: "Roast or toast", testId: "roast-button", run: () => openRoast("roast") },
    { id: "readme", icon: "readme", title: "README cards", testId: "readme-showcase-button", run: () => runReportAction({ type: "readme" }) },
  ];
  if (shareable) {
    items.push({ id: "battle", icon: "versus", title: "Battle someone", testId: "battle-button", href: `/compare?mode=battle&a=${encodeURIComponent(username)}` });
  }

  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-print-hide>
      {items.map((item) => {
        const Icon = FEATURE_ICONS[item.icon];
        const description = item.id === "battle" ? "Two developers, six rounds, a winner." : help(item.id, "");
        const preview = previews?.[item.id] ?? defaultPreview(item.id);
        // The whole card is clickable through the title control's stretched ::after,
        // so a secondary link ("Every year") can sit inside the card without nesting.
        const className =
          "text-left text-sm font-semibold after:absolute after:inset-0 after:rounded-lg after:content-[''] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-ring";
        return (
          <li
            key={item.id}
            className="group relative flex flex-col rounded-lg border border-border bg-card p-4 shadow-card transition-colors hover:border-border-strong hover:bg-muted/40"
          >
            <span className="flex items-center justify-between">
              <span className="grid size-8 place-items-center rounded-md bg-muted" style={{ color: FEATURE_TINTS[item.icon] }}>
                <Icon aria-hidden="true" className="size-4" />
              </span>
              <ArrowUpRight aria-hidden="true" className="size-4 text-subtle-foreground transition-[transform,color] group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-foreground" />
            </span>
            {preview && (
              <span aria-hidden="true" className="mt-3 flex h-24 items-center justify-center overflow-hidden rounded-md border border-night-border bg-night p-2 text-night-foreground">
                {preview}
              </span>
            )}
            <span className="mt-3">
              {item.href ? (
                <Link href={item.href} className={className} data-testid={item.testId}>
                  {item.title}
                </Link>
              ) : (
                <button type="button" onClick={item.run} className={className} data-testid={item.testId}>
                  {item.title}
                </button>
              )}
            </span>
            <span className="mt-0.5 block text-xs text-muted-foreground">{description}</span>
            {item.also && (
              <Link href={item.also.href} className="relative z-10 mt-2 self-start text-xs text-accent hover:underline" data-testid={item.also.testId}>
                {item.also.label} →
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}
