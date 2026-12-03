"use client";

import { useId, useRef, useState } from "react";
import { FeatureBrowser } from "@/components/features/feature-browser";
import { usePauseOffscreen } from "@/components/motion/use-pause-offscreen";
import { FEATURE_SECTIONS, type FeatureSection, featuresInSection } from "@/lib/features";
import { cn } from "@/lib/utils";

/** The feature each section opens on: the one with the strongest picture. */
const LEAD: Record<FeatureSection, string> = {
  hire: "three-way",
  learn: "proofs",
  share: "card",
};

function Panel({
  section,
  signedIn,
  extras,
  hidden,
  labelledBy,
  id,
}: {
  section: FeatureSection;
  signedIn: boolean;
  extras: Partial<Record<string, React.ReactNode>>;
  hidden: boolean;
  labelledBy: string;
  id: string;
}) {
  // Report tools first (they open on the sample below), then the pages.
  const features = [...featuresInSection(section)].sort((a, b) => Number(a.kind === "page") - Number(b.kind === "page"));
  return (
    <div role="tabpanel" id={id} aria-labelledby={labelledBy} hidden={hidden}>
      <FeatureBrowser features={features} signedIn={signedIn} extras={extras} lead={LEAD[section]} />
    </div>
  );
}

/**
 * Every tool, in three sections (Hire, Learn, Share). Each tab is a
 * list on the right and one large live preview on the left that follows the
 * row under the pointer or focus. Report tools open on the sample report below.
 * `extras` are previews rendered on the server (the sample's card, README card
 * and medallions), by feature id. All panels stay mounted, so links work without JS.
 */
export function FeatureShowcase({ signedIn, extras = {} }: { signedIn: boolean; extras?: Partial<Record<string, React.ReactNode>> }) {
  const ref = useRef<HTMLDivElement>(null);
  usePauseOffscreen(ref);
  const [tab, setTab] = useState<FeatureSection>("hire");
  const base = useId();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const select = (index: number) => {
    const next = FEATURE_SECTIONS[(index + FEATURE_SECTIONS.length) % FEATURE_SECTIONS.length];
    setTab(next.id);
    tabRefs.current[FEATURE_SECTIONS.indexOf(next)]?.focus();
  };

  return (
    <div ref={ref} data-testid="feature-bento">
      <div role="tablist" aria-label="Features" className="flex gap-1 overflow-x-auto border-b border-border">
        {FEATURE_SECTIONS.map((section, index) => {
          const selected = section.id === tab;
          return (
            <button
              key={section.id}
              ref={(element) => {
                tabRefs.current[index] = element;
              }}
              type="button"
              role="tab"
              id={`${base}-tab-${section.id}`}
              aria-selected={selected}
              aria-controls={`${base}-panel-${section.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setTab(section.id)}
              onKeyDown={(event) => {
                if (event.key === "ArrowRight") {
                  event.preventDefault();
                  select(index + 1);
                }
                if (event.key === "ArrowLeft") {
                  event.preventDefault();
                  select(index - 1);
                }
              }}
              className={cn(
                "relative -mb-px shrink-0 border-b-2 px-4 pb-3 pt-1 text-left transition-colors",
                selected ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              <span className="block text-base font-semibold">{section.label}</span>
              <span className="hidden text-xs text-muted-foreground sm:block">{featuresInSection(section.id).length} tools</span>
            </button>
          );
        })}
      </div>
      <p className="mt-5 text-muted-foreground">{FEATURE_SECTIONS.find((section) => section.id === tab)?.description}</p>
      <div className="mt-6">
        {FEATURE_SECTIONS.map((section) => (
          <Panel
            key={section.id}
            id={`${base}-panel-${section.id}`}
            labelledBy={`${base}-tab-${section.id}`}
            section={section.id}
            signedIn={signedIn}
            extras={extras}
            hidden={section.id !== tab}
          />
        ))}
      </div>
    </div>
  );
}
