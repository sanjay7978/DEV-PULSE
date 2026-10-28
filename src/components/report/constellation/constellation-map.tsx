import type { Constellation, Star } from "@/lib/constellation";
import { cn } from "@/lib/utils";

/**
 * Draws a Code Constellation as SVG. No hooks, so it renders on the server
 * (the landing hero) as well as inside the interactive client wrapper.
 */

export const starColor = (color: number | null) => (color === null ? "var(--star-other)" : `var(--star-${color + 1})`);
export const linkKey = (from: string, to: string) => `${from}\u0000${to}`;

const LABELS = 6;
const STAR_DELAY_MS = 70;

const labelText = (name: string) => (name.length > 22 ? `${name.slice(0, 21)}…` : name);

/** Names the biggest stars, skipping any label that would overlap another label or star. */
function labelStars(stars: Star[], width: number): Set<string> {
  const boxes: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
  const overlaps = (box: (typeof boxes)[number]) => boxes.some((other) => box.x1 < other.x2 && box.x2 > other.x1 && box.y1 < other.y2 && box.y2 > other.y1);
  const labelled = new Set<string>();
  for (const star of [...stars].sort((a, b) => (b.commits ?? 0) - (a.commits ?? 0) || a.name.localeCompare(b.name))) {
    if (labelled.size >= LABELS) break;
    const half = (labelText(star.name).length * 7.8) / 2;
    const box = { x1: star.x - half, y1: star.y + star.r + 5, x2: star.x + half, y2: star.y + star.r + 22 };
    const hitsStar = stars.some((other) => other !== star && other.x + other.r > box.x1 && other.x - other.r < box.x2 && other.y + other.r > box.y1 && other.y - other.r < box.y2);
    if (box.x1 < 0 || box.x2 > width || hitsStar || overlaps(box)) continue;
    boxes.push(box);
    labelled.add(star.name);
  }
  return labelled;
}

export interface ConstellationHighlight {
  stars: Set<string>;
  links: Set<string>;
}

export function ConstellationMap({
  constellation,
  id,
  animate = true,
  highlight = null,
  active = null,
  starProps,
  className,
  labels = true,
}: {
  constellation: Constellation;
  /** Prefix for the SVG gradient ids; unique per page. */
  id: string;
  animate?: boolean;
  /** When set, everything outside it dims. */
  highlight?: ConstellationHighlight | null;
  /** The star under the pointer or keyboard focus: drawn with a focus ring. */
  active?: string | null;
  /** Extra props for each star's group: handlers and accessibility for the interactive map. */
  starProps?: (star: Star) => React.SVGProps<SVGGElement>;
  className?: string;
  labels?: boolean;
}) {
  const { width, height, stars, links, background } = constellation;
  const byName = new Map(stars.map((star) => [star.name, star]));
  const labelled = labelStars(stars, width);
  const linksStart = 300 + stars.length * STAR_DELAY_MS;
  const dim = (on: boolean) => (highlight && !on ? 0.28 : 1);

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className={cn("block h-auto w-full", className)} aria-hidden={starProps ? undefined : true} role={starProps ? "group" : undefined}>
      <defs>
        {[0, 1, 2, 3, 4, null].map((color) => (
          <radialGradient key={String(color)} id={`${id}-glow-${color ?? "other"}`}>
            <stop offset="0%" style={{ stopColor: starColor(color), stopOpacity: 0.55 }} />
            <stop offset="100%" style={{ stopColor: starColor(color), stopOpacity: 0 }} />
          </radialGradient>
        ))}
      </defs>

      <g aria-hidden="true">
        {background.map((dot, index) => (
          <circle
            key={index}
            cx={dot.x}
            cy={dot.y}
            r={dot.r}
            fill="var(--night-foreground)"
            opacity={0.35}
            className={animate ? "twinkle" : undefined}
            style={animate ? { animationDelay: `${dot.delay}s` } : undefined}
          />
        ))}
      </g>

      <g aria-hidden="true">
        {links.map((link, index) => {
          const from = byName.get(link.from)!;
          const to = byName.get(link.to)!;
          const on = highlight?.links.has(linkKey(link.from, link.to)) ?? false;
          return (
            <line
              key={linkKey(link.from, link.to)}
              x1={from.x}
              y1={from.y}
              x2={to.x}
              y2={to.y}
              pathLength={1}
              stroke="var(--night-foreground)"
              strokeOpacity={on ? 0.75 : highlight ? 0.06 : 0.22}
              strokeWidth={on ? 1.8 : 1}
              strokeLinecap="round"
              className={cn("transition-[stroke-opacity] duration-300", animate && "link-draw")}
              style={animate ? { animationDelay: `${linksStart + index * 60}ms` } : undefined}
              data-testid="constellation-link"
              data-on={on || undefined}
            />
          );
        })}
      </g>

      {stars.map((star) => {
        const color = starColor(star.color);
        const on = highlight?.stars.has(star.name) ?? false;
        const extra = starProps?.(star);
        return (
          <g key={star.name} opacity={dim(on)} className="transition-opacity duration-300 outline-none" data-testid="constellation-star" data-star={star.name} {...extra}>
            <g className={animate ? "star-pop" : undefined} style={animate ? { animationDelay: `${300 + star.order * STAR_DELAY_MS}ms` } : undefined}>
              <circle cx={star.x} cy={star.y} r={star.r * 2.4} fill={`url(#${id}-glow-${star.color ?? "other"})`} opacity={star.counted ? star.glow : star.glow * 0.4} />
              {star.counted ? (
                <circle cx={star.x} cy={star.y} r={star.r} fill={color} fillOpacity={0.35 + 0.65 * star.glow} />
              ) : (
                <circle cx={star.x} cy={star.y} r={star.r - 1} fill="none" stroke={color} strokeOpacity={0.7} strokeWidth={1.5} strokeDasharray="3 3" />
              )}
              {star.tests && <circle cx={star.x} cy={star.y} r={star.r + 4} fill="none" stroke={color} strokeOpacity={0.75} strokeWidth={1.2} />}
              {star.ci && <circle cx={star.x + (star.r + 4) * 0.7071} cy={star.y - (star.r + 4) * 0.7071} r={2.8} fill="var(--night-foreground)" />}
              {active === star.name && <circle cx={star.x} cy={star.y} r={star.r + 9} fill="none" stroke="var(--night-foreground)" strokeWidth={1.5} strokeDasharray="4 3" />}
              {labels && labelled.has(star.name) && (
                <text
                  x={star.x}
                  y={star.y + star.r + 18}
                  textAnchor="middle"
                  className="hidden font-mono sm:inline"
                  fontSize={13}
                  fill="var(--night-muted)"
                >
                  {labelText(star.name)}
                </text>
              )}
              {/* A larger invisible target, so small stars are easy to hover and tap. */}
              {starProps && <circle cx={star.x} cy={star.y} r={Math.max(star.r + 6, 16)} fill="transparent" />}
            </g>
          </g>
        );
      })}
    </svg>
  );
}
