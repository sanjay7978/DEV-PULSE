import { forwardRef } from "react";
import type { XrayBoxDto, XrayDto } from "@/lib/schemas";
import type { XrayLayer } from "@/lib/xray";

/** Each box's colour: the constellation's star tokens. */
export const LAYER_COLORS: Record<XrayLayer, string> = {
  client: "var(--star-2)",
  server: "var(--star-1)",
  core: "var(--star-other)",
  data: "var(--star-3)",
  ai: "var(--star-5)",
  tests: "var(--star-4)",
  ci: "var(--star-2)",
  ship: "var(--star-other)",
};

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const easeOut = (t: number) => 1 - (1 - t) ** 3;

interface Point {
  x: number;
  y: number;
}

/** A smooth curve from the side of one box to the facing side of another. */
export function edgePath(from: XrayBoxDto, to: XrayBoxDto): { d: string; mid: Point; horizontal: boolean } {
  const a = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
  const b = { x: to.x + to.width / 2, y: to.y + to.height / 2 };
  let start: Point;
  let end: Point;
  if (Math.abs(b.x - a.x) > Math.abs(b.y - a.y) * 1.2) {
    const right = b.x > a.x;
    start = { x: right ? from.x + from.width : from.x, y: a.y };
    end = { x: right ? to.x : to.x + to.width, y: b.y };
    const bend = (end.x - start.x) / 2;
    return { d: `M ${start.x} ${start.y} C ${start.x + bend} ${start.y}, ${end.x - bend} ${end.y}, ${end.x} ${end.y}`, mid: { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 }, horizontal: true };
  }
  const down = b.y > a.y;
  start = { x: a.x, y: down ? from.y + from.height : from.y };
  end = { x: b.x, y: down ? to.y : to.y + to.height };
  const bend = (end.y - start.y) / 2;
  return { d: `M ${start.x} ${start.y} C ${start.x} ${start.y + bend}, ${end.x} ${end.y - bend}, ${end.x} ${end.y}`, mid: { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 }, horizontal: false };
}

function shorten(path: string, max = 30): string {
  return path.length <= max ? path : `…${path.slice(-(max - 1))}`;
}

/**
 * The X-ray as SVG, a pure function of `progress` (0 → 1): a scan line
 * sweeps down and boxes develop as it passes, then the arrows draw in and
 * pulses run along them. Reduced motion passes progress 1 and no pulses.
 */
export const XrayDiagram = forwardRef<
  SVGSVGElement,
  { xray: XrayDto; progress: number; pulses: boolean; selected: XrayLayer | null; onSelect: (layer: XrayLayer) => void; idPrefix?: string }
>(function XrayDiagram({ xray, progress, pulses, selected, onSelect, idPrefix = "xray" }, ref) {
  const scan = clamp01(progress / 0.65);
  const scanY = scan * xray.height;
  const linkProgress = easeOut(clamp01((progress - 0.55) / 0.35));
  const boxes = new Map(xray.boxes.map((box) => [box.id, box]));

  return (
    <svg
      ref={ref}
      viewBox={`0 0 ${xray.width} ${xray.height}`}
      className="h-auto w-full min-w-[680px]"
      role="group"
      aria-label={`Architecture diagram: ${xray.boxes.map((box) => box.label).join(", ")}`}
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <pattern id={`${idPrefix}-grid`} width="28" height="28" patternUnits="userSpaceOnUse">
          <path d="M 28 0 L 0 0 0 28" fill="none" stroke="var(--night-border)" strokeWidth="0.6" />
        </pattern>
        <linearGradient id={`${idPrefix}-scan`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--star-2)" stopOpacity="0" />
          <stop offset="100%" stopColor="var(--star-2)" stopOpacity="0.35" />
        </linearGradient>
        <filter id={`${idPrefix}-glow`} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="6" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <marker id={`${idPrefix}-arrow`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--night-muted)" />
        </marker>
      </defs>
      <rect width={xray.width} height={xray.height} fill="var(--night)" />
      <rect width={xray.width} height={xray.height} fill={`url(#${idPrefix}-grid)`} opacity="0.7" />

      {/* Arrows. */}
      {xray.edges.map((edge, index) => {
        const from = boxes.get(edge.from);
        const to = boxes.get(edge.to);
        if (!from || !to) return null;
        const path = edgePath(from, to);
        const { d } = path;
        // Labels on side-by-side arrows sit above the line, clear of the arrowhead.
        const mid = path.horizontal ? { x: path.mid.x, y: path.mid.y - 18 } : path.mid;
        const id = `${idPrefix}-edge-${index}`;
        const visible = clamp01(linkProgress * xray.edges.length - index);
        return (
          <g key={id} opacity={visible > 0 ? 1 : 0}>
            <path id={id} d={d} fill="none" stroke="var(--night-muted)" strokeOpacity="0.55" strokeWidth="1.5" pathLength={1} strokeDasharray="1" strokeDashoffset={1 - visible} markerEnd={visible >= 1 ? `url(#${idPrefix}-arrow)` : undefined} />
            {visible >= 1 && (
              <>
                <rect x={mid.x - edge.label.length * 3.3 - 6} y={mid.y - 9} width={edge.label.length * 6.6 + 12} height={18} rx={9} fill="var(--night)" stroke="var(--night-border)" />
                <text x={mid.x} y={mid.y + 3.5} textAnchor="middle" fontSize="10" fontFamily="var(--font-mono), monospace" fill="var(--night-muted)">
                  {edge.label}
                </text>
                {pulses && (
                  <circle r="3.2" fill={LAYER_COLORS[edge.from]} filter={`url(#${idPrefix}-glow)`}>
                    <animateMotion dur={`${2.4 + index * 0.35}s`} repeatCount="indefinite" begin={`${index * 0.4}s`}>
                      <mpath href={`#${id}`} />
                    </animateMotion>
                  </circle>
                )}
              </>
            )}
          </g>
        );
      })}

      {/* Boxes develop as the scan passes them. */}
      {xray.boxes.map((box) => {
        const shown = easeOut(clamp01((scanY - box.y) / (box.height * 0.8)));
        const color = LAYER_COLORS[box.id];
        const active = selected === box.id;
        return (
          <g
            key={box.id}
            transform={`translate(${box.x} ${box.y})`}
            opacity={shown}
            role="button"
            tabIndex={shown > 0.5 ? 0 : -1}
            aria-label={`${box.label}: ${box.files} ${box.files === 1 ? "file" : "files"}${box.technologies.length ? `, ${box.technologies.join(", ")}` : ""}`}
            aria-pressed={active}
            onClick={() => onSelect(box.id)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onSelect(box.id);
              }
            }}
            className="cursor-pointer outline-none [&:focus-visible>rect:first-child]:stroke-[3]"
            data-testid={idPrefix === "xray" ? "xray-box" : undefined}
            data-layer={idPrefix === "xray" ? box.id : undefined}
          >
            <rect width={box.width} height={box.height} rx="14" fill="var(--night)" stroke={color} strokeOpacity={active ? 1 : 0.6} strokeWidth={active ? 2.5 : 1.4} filter={active ? `url(#${idPrefix}-glow)` : undefined} />
            <rect width={box.width} height={box.height} rx="14" fill={color} opacity={active ? 0.12 : 0.06} />
            <circle cx="18" cy="22" r="4" fill={color} />
            <text x="30" y="26" fontSize="14" fontWeight="600" fill="var(--night-foreground)" fontFamily="var(--font-sans), sans-serif">
              {box.label}
            </text>
            <text x={box.width - 14} y="26" textAnchor="end" fontSize="10.5" fill="var(--night-muted)" fontFamily="var(--font-mono), monospace">
              {box.files} {box.files === 1 ? "file" : "files"}
            </text>
            {box.technologies.length > 0 && (
              <text x="16" y="48" fontSize="10.5" fill={color} fontFamily="var(--font-mono), monospace">
                {box.technologies.slice(0, 3).join(" · ")}
              </text>
            )}
            {box.keyPaths.slice(0, box.technologies.length > 0 ? 3 : 4).map((path, index) => (
              <text key={path} x="16" y={(box.technologies.length > 0 ? 70 : 52) + index * 17} fontSize="10.5" fill="var(--night-muted)" fontFamily="var(--font-mono), monospace">
                {shorten(path)}
              </text>
            ))}
          </g>
        );
      })}

      {/* The scan line and its glow. */}
      {scan < 1 && (
        <g aria-hidden="true">
          <rect x="0" y={Math.max(0, scanY - 90)} width={xray.width} height={Math.min(90, scanY)} fill={`url(#${idPrefix}-scan)`} />
          <line x1="0" x2={xray.width} y1={scanY} y2={scanY} stroke="var(--star-2)" strokeWidth="2" filter={`url(#${idPrefix}-glow)`} />
        </g>
      )}
    </svg>
  );
});
