"use client";

import { CircleCheck, GitCommitHorizontal, Sparkles, UserRound, Workflow } from "lucide-react";
import { useMemo, useState } from "react";
import { type Constellation, constellationSummary, type Star } from "@/lib/constellation";
import { cn } from "@/lib/utils";
import { FOCUS_PROJECT_EVENT, OPEN_TAB_EVENT } from "../hub/report-tabs";
import { ConstellationMap, type ConstellationHighlight, linkKey, starColor } from "./constellation-map";

/** Opens the Projects tab and scrolls to that repo's card. */
function openProject(name: string) {
  window.dispatchEvent(new CustomEvent(OPEN_TAB_EVENT, { detail: "projects" }));
  // Let the tab panel unhide before the grid looks for the card.
  window.setTimeout(() => window.dispatchEvent(new CustomEvent(FOCUS_PROJECT_EVENT, { detail: name })), 60);
}

function describe(star: Star): string {
  return [
    star.name,
    star.language,
    star.commits !== null ? `${star.commits} ${star.commits === 1 ? "commit" : "commits"}` : null,
    star.authoredShare !== null ? `${Math.round(star.authoredShare * 100)}% their code` : null,
    star.technologies.length > 0 ? star.technologies.join(", ") : null,
    star.tests ? "has tests" : null,
    star.ci ? "has CI" : null,
    star.counted ? null : "not counted in the score",
  ]
    .filter(Boolean)
    .join(", ");
}

/**
 * The interactive Code Constellation: hover or focus a star for its card,
 * hover a technology to light up its constellation, click a star to open
 * the repo in the Projects tab.
 */
export function CodeConstellation({ constellation, compact, Heading }: { constellation: Constellation; compact?: Constellation; Heading: "h2" | "h3" }) {
  const [active, setActive] = useState<string | null>(null);
  const [technology, setTechnology] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const shownTechnology = technology ?? pinned;

  const highlight = useMemo<ConstellationHighlight | null>(() => {
    if (shownTechnology) {
      return {
        stars: new Set(constellation.stars.filter((item) => item.technologies.includes(shownTechnology)).map((item) => item.name)),
        links: new Set(constellation.links.filter((link) => link.technologies.includes(shownTechnology)).map((link) => linkKey(link.from, link.to))),
      };
    }
    if (active) {
      const touching = constellation.links.filter((link) => link.from === active || link.to === active);
      return {
        stars: new Set([active, ...touching.flatMap((link) => [link.from, link.to])]),
        links: new Set(touching.map((link) => linkKey(link.from, link.to))),
      };
    }
    return null;
  }, [active, constellation, shownTechnology]);

  const summary = constellationSummary(constellation);

  function sky(layout: Constellation, id: string) {
    const star = layout.stars.find((item) => item.name === active) ?? null;
    const below = star ? star.y < layout.height * 0.35 : false;
    return (
      <>
        <ConstellationMap
          constellation={layout}
          id={id}
          highlight={highlight}
          active={active}
          starProps={(item) => ({
            role: "button",
            tabIndex: 0,
            "aria-label": `${describe(item)}. Open in projects.`,
            style: { cursor: "pointer" },
            onPointerEnter: () => setActive(item.name),
            onPointerLeave: () => setActive((current) => (current === item.name ? null : current)),
            onFocus: () => setActive(item.name),
            onBlur: () => setActive((current) => (current === item.name ? null : current)),
            onClick: () => openProject(item.name),
            onKeyDown: (event: React.KeyboardEvent) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                openProject(item.name);
              }
            },
          })}
        />
        {star && <StarCard star={star} layout={layout} below={below} />}
      </>
    );
  }

  return (
    <section aria-labelledby="constellation-title" className="overflow-hidden rounded-xl border border-night-border bg-night text-night-foreground" data-testid="constellation">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-5 pt-5 sm:px-6">
        <Heading id="constellation-title" className="flex items-center gap-2 font-mono text-[11px] font-normal uppercase tracking-[0.18em] text-night-muted">
          <Sparkles aria-hidden="true" className="size-3.5" style={{ color: "var(--star-1)" }} />
          Code constellation
        </Heading>
        <p className="text-xs text-night-muted">{summary}</p>
      </div>

      {compact ? (
        <>
          <div className="relative hidden px-4 sm:block">{sky(constellation, "report-sky")}</div>
          <div className="relative px-2 sm:hidden">{sky(compact, "report-sky-compact")}</div>
        </>
      ) : (
        <div className="relative px-2 sm:px-4">{sky(constellation, "report-sky")}</div>
      )}

      <div className="flex flex-col gap-3 border-t border-night-border px-5 py-4 text-xs sm:px-6">
        <ul className="flex flex-wrap gap-x-4 gap-y-1.5" aria-label="Languages">
          {constellation.languages.map((language) => (
            <li key={language.name} className="inline-flex items-center gap-1.5 text-night-muted">
              <span aria-hidden="true" className="size-2.5 rounded-full" style={{ background: starColor(language.color) }} />
              <span className="text-night-foreground">{language.name}</span>
              <span className="font-mono tabular-nums">{language.count}</span>
            </li>
          ))}
        </ul>

        {constellation.technologies.length > 0 && (
          <div role="group" aria-label="Light up a constellation" className="flex flex-wrap items-center gap-2" data-print-hide>
            <span className="text-night-muted">Constellations:</span>
            {constellation.technologies.slice(0, 8).map((item) => (
              <button
                key={item.name}
                type="button"
                aria-pressed={pinned === item.name}
                onPointerEnter={() => setTechnology(item.name)}
                onPointerLeave={() => setTechnology(null)}
                onFocus={() => setTechnology(item.name)}
                onBlur={() => setTechnology(null)}
                onClick={() => setPinned((current) => (current === item.name ? null : item.name))}
                className={cn(
                  "rounded-full border px-2.5 py-0.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--star-1)]",
                  shownTechnology === item.name ? "border-night-foreground bg-night-foreground text-night" : "border-night-border text-night-foreground hover:border-night-muted",
                )}
                data-testid="constellation-technology"
              >
                {item.name} <span className="font-mono tabular-nums opacity-70">{item.count}</span>
              </button>
            ))}
          </div>
        )}

        <p className="text-night-muted">
          Size = commits · brightness = recent activity · <span className="whitespace-nowrap">ring = tests</span> · dot = CI · dashed = not counted in the score
        </p>
      </div>
    </section>
  );
}

function StarCard({ star, layout, below }: { star: Star; layout: Constellation; below: boolean }) {
  return (
    <div
      aria-hidden="true"
      data-testid="constellation-card"
      className="pointer-events-none absolute z-10 w-60 rounded-lg border border-night-border bg-night/95 p-3 text-xs shadow-xl backdrop-blur"
      style={{
        left: `clamp(8rem, ${(star.x / layout.width) * 100}%, calc(100% - 8rem))`,
        top: `${(star.y / layout.height) * 100}%`,
        transform: below ? "translate(-50%, 1.75rem)" : "translate(-50%, calc(-100% - 1.75rem))",
      }}
    >
      <p className="flex items-center gap-2 font-mono text-sm font-medium">
        <span className="size-2.5 shrink-0 rounded-full" style={{ background: starColor(star.color) }} />
        <span className="truncate">{star.name}</span>
      </p>
      <p className="mt-1 text-night-muted">
        {star.language ?? "No main language"}
        {!star.counted && " · not counted in the score"}
      </p>
      {star.technologies.length > 0 && <p className="mt-2 text-night-foreground">{star.technologies.slice(0, 5).join(" · ")}</p>}
      <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-night-muted">
        {star.commits !== null && (
          <span className="inline-flex items-center gap-1">
            <GitCommitHorizontal className="size-3.5" />
            {star.commits} {star.commits === 1 ? "commit" : "commits"}
          </span>
        )}
        {star.authoredShare !== null && (
          <span className="inline-flex items-center gap-1">
            <UserRound className="size-3.5" />
            {Math.round(star.authoredShare * 100)}% theirs
          </span>
        )}
        {star.tests && (
          <span className="inline-flex items-center gap-1">
            <CircleCheck className="size-3.5" />
            Tests
          </span>
        )}
        {star.ci && (
          <span className="inline-flex items-center gap-1">
            <Workflow className="size-3.5" />
            CI
          </span>
        )}
      </p>
      <p className="mt-2 text-[11px] text-night-muted">Click to open in Projects</p>
    </div>
  );
}
