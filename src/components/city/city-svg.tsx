import { type City, type CityBuilding, drawOrder, isoPoint, type Rotation, rotatePoint, rotateRect, shade, viewBox } from "@/lib/code-city";

const pts = (points: Array<{ x: number; y: number }>) => points.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(" ");

interface Rect {
  x: number;
  y: number;
  w: number;
  d: number;
}

/** A building's faces, windows and rooftop, in screen space for one rotation. */
function Building({ building, rect, night, selected, gold }: { building: CityBuilding; rect: Rect; night: boolean; selected: boolean; gold: string }) {
  const h = building.floors;
  const { x, y, w, d } = rect;
  const p = (px: number, py: number, pz = 0) => isoPoint(px, py, pz);
  const top = [p(x, y, h), p(x + w, y, h), p(x + w, y + d, h), p(x, y + d, h)];
  const right = [p(x + w, y, h), p(x + w, y + d, h), p(x + w, y + d), p(x + w, y)];
  const left = [p(x, y + d, h), p(x + w, y + d, h), p(x + w, y + d), p(x, y + d)];
  const dim = night ? -0.45 : 0;
  const stroke = selected ? "#ffffff" : building.ghost ? building.color : "rgb(0 0 0 / 0.25)";

  if (building.ghost) {
    return (
      <g opacity={selected ? 0.95 : 0.6}>
        {[right, left, top].map((face, index) => (
          <polygon key={index} points={pts(face)} fill={building.color} fillOpacity={0.06} stroke={stroke} strokeWidth={selected ? 1.6 : 1} strokeDasharray="3 3" />
        ))}
      </g>
    );
  }

  // Windows: one per cell and floor on both visible faces; lit at night only when the repo has tests.
  const windowFill = night ? (building.tests ? "#ffd866" : "#141922") : shade(building.color, 0.6);
  const windowOpacity = night ? (building.tests ? 0.95 : 0.9) : 0.55;
  const windows: Array<Array<{ x: number; y: number }>> = [];
  for (let floor = 0; floor < h; floor++) {
    const z0 = floor + 0.28;
    const z1 = floor + 0.72;
    for (let cell = 0; cell < d; cell++) {
      const a = y + cell + 0.28;
      const b = y + cell + 0.72;
      windows.push([p(x + w, a, z1), p(x + w, b, z1), p(x + w, b, z0), p(x + w, a, z0)]);
    }
    for (let cell = 0; cell < w; cell++) {
      const a = x + cell + 0.28;
      const b = x + cell + 0.72;
      windows.push([p(a, y + d, z1), p(b, y + d, z1), p(b, y + d, z0), p(a, y + d, z0)]);
    }
  }

  const roof = p(x + w / 2, y + d / 2, h);
  const floorPx = isoPoint(0, 0, 1).y - isoPoint(0, 0, 0).y; // negative: one floor up on screen
  return (
    <g>
      <polygon points={pts(right)} fill={shade(building.color, -0.18 + dim)} stroke={stroke} strokeWidth={selected ? 1.6 : 0.6} />
      <polygon points={pts(left)} fill={shade(building.color, -0.42 + dim)} stroke={stroke} strokeWidth={selected ? 1.6 : 0.6} />
      <g className={night && building.tests ? "city-lit" : undefined}>
        {windows.map((window, index) => (
          <polygon key={index} points={pts(window)} fill={windowFill} fillOpacity={windowOpacity} />
        ))}
      </g>
      <polygon points={pts(top)} fill={shade(building.color, 0.22 + dim)} stroke={stroke} strokeWidth={selected ? 1.6 : 0.6} />

      {building.spire && (
        <polygon
          points={pts([p(x + w * 0.3, y + d * 0.3, h), p(x + w * 0.7, y + d * 0.3, h), p(x + w * 0.7, y + d * 0.7, h)]) + " " + `${roof.x},${(roof.y + floorPx * 5).toFixed(1)}`}
          fill={`url(#${gold})`}
          stroke="#a2720b"
          strokeWidth="0.6"
        />
      )}
      {building.ci && !building.spire && (
        <g>
          <line x1={roof.x + 5} y1={roof.y} x2={roof.x + 5} y2={roof.y + floorPx * 2.4} stroke="#c9d1d9" strokeWidth="1.2" />
          <circle cx={roof.x + 5} cy={roof.y + floorPx * 2.4} r="2.4" fill="#ff5b5b" className="city-antenna" />
        </g>
      )}
      {building.live && (
        <g>
          <line x1={roof.x - 5} y1={roof.y} x2={roof.x - 5} y2={roof.y + floorPx * 2.6} stroke="#e6edf3" strokeWidth="1" />
          <polygon points={`${roof.x - 5},${roof.y + floorPx * 2.6} ${roof.x + 4},${roof.y + floorPx * 2.25} ${roof.x - 5},${roof.y + floorPx * 1.9}`} fill="#3fb950" />
        </g>
      )}
      {building.crane && (
        <g stroke="#e3b341" strokeWidth="1.3" fill="none">
          <line x1={roof.x} y1={roof.y} x2={roof.x} y2={roof.y + floorPx * 3.4} />
          <line x1={roof.x - 6} y1={roof.y + floorPx * 3.4} x2={roof.x + 16} y2={roof.y + floorPx * 3.4} />
          <line x1={roof.x + 14} y1={roof.y + floorPx * 3.4} x2={roof.x + 14} y2={roof.y + floorPx * 2.2} strokeWidth="0.8" />
        </g>
      )}
    </g>
  );
}

/**
 * The city as SVG: ground, districts, trees and buildings in painter's order
 * for the chosen quarter turn. Hook-free, so it renders on the server, in
 * print and without JavaScript. `buildingProps` adds the interactive layer.
 */
export function CitySvg({
  city,
  rotation = 0,
  night = false,
  time = null,
  selected = null,
  animate = false,
  buildingProps,
  className,
  title,
  id = "city",
}: {
  city: City;
  rotation?: Rotation;
  night?: boolean;
  /** Time machine: only repos created by this time (ms) are built. */
  time?: number | null;
  selected?: string | null;
  /** Buildings rise from the ground once, in creation order. */
  animate?: boolean;
  buildingProps?: (building: CityBuilding) => React.SVGProps<SVGGElement>;
  className?: string;
  title?: string;
  /** Prefix for gradient ids: unique per city on the page. */
  id?: string;
}) {
  const box = viewBox(city, rotation);
  const size = rotation % 2 === 0 ? { w: city.width, d: city.depth } : { w: city.depth, d: city.width };
  const ground = [isoPoint(0, 0), isoPoint(size.w, 0), isoPoint(size.w, size.d), isoPoint(0, size.d)];
  const ordered = drawOrder(city.buildings, rotation, city);

  return (
    <svg viewBox={`${box.x} ${box.y} ${box.width} ${box.height}`} className={className} role="img" aria-label={title} xmlns="http://www.w3.org/2000/svg" data-city>
      <defs>
        <linearGradient id={`${id}-sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={night ? "#060a14" : "#7fb4ff"} />
          <stop offset="100%" stopColor={night ? "#1a2240" : "#dcecff"} />
        </linearGradient>
        <linearGradient id={`${id}-gold`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fff4b8" />
          <stop offset="60%" stopColor="#f2c94c" />
          <stop offset="100%" stopColor="#a2720b" />
        </linearGradient>
      </defs>
      <rect x={box.x} y={box.y} width={box.width} height={box.height} fill={`url(#${id}-sky)`} />
      {night &&
        Array.from({ length: 40 }, (_, index) => (
          <circle key={index} cx={box.x + ((index * 7919) % 997) / 997 * box.width} cy={box.y + ((index * 104729) % 613) / 613 * box.height * 0.45} r={((index * 31) % 3) * 0.4 + 0.5} fill="#ffffff" opacity={0.6} />
        ))}

      <polygon points={pts(ground)} fill={night ? "#161b24" : "#4a5361"} />
      {city.districts.map((district) => {
        const rect = rotateRect(district, rotation, city);
        const corners = [isoPoint(rect.x, rect.y), isoPoint(rect.x + rect.w, rect.y), isoPoint(rect.x + rect.w, rect.y + rect.d), isoPoint(rect.x, rect.y + rect.d)];
        return <polygon key={district.language} points={pts(corners)} fill={shade(district.color, night ? -0.78 : -0.55)} stroke={shade(district.color, night ? -0.4 : -0.1)} strokeWidth="1" />;
      })}

      {city.trees.map((tree, index) => {
        const point = rotatePoint(tree.x, tree.y, rotation, city);
        const base = isoPoint(point.x, point.y);
        const radius = tree.size * ISO_TREE;
        return (
          <g key={index}>
            <ellipse cx={base.x} cy={base.y} rx={radius} ry={radius / 2} fill="rgb(0 0 0 / 0.25)" />
            <circle cx={base.x} cy={base.y - radius * 1.2} r={radius} fill={night ? "#1d4d2a" : "#2ea043"} />
          </g>
        );
      })}

      {ordered.map((building) => {
        const rect = rotateRect(building, rotation, city);
        const built = time === null || Date.parse(building.createdAt) <= time;
        const base = isoPoint(rect.x + rect.w / 2, rect.y + rect.d / 2);
        const props = buildingProps?.(building) ?? {};
        return (
          <g
            key={building.name}
            {...props}
            className={[animate ? "city-rise" : "", built ? "" : "city-unbuilt", props.className ?? ""].join(" ").trim() || undefined}
            style={{ ...props.style, transformOrigin: `${base.x}px ${base.y}px`, animationDelay: animate ? `${building.order * 45}ms` : undefined }}
            data-building={building.name}
          >
            <Building building={building} rect={rect} night={night} selected={selected === building.name} gold={`${id}-gold`} />
          </g>
        );
      })}

      {/* District names last, on small plates, so buildings in front never cover them. */}
      {city.districts.map((district) => {
        const rect = rotateRect(district, rotation, city);
        const label = isoPoint(rect.x, rect.y + rect.d);
        const width = district.language.length * 6.4 + 14;
        return (
          <g key={district.language} aria-hidden="true">
            <rect x={label.x - width - 2} y={label.y + 3} width={width} height={17} rx={8.5} fill="#0d1117" fillOpacity={0.78} stroke={district.color} strokeOpacity={0.7} />
            <text x={label.x - width / 2 - 2} y={label.y + 15} fontSize="10.5" fontWeight="600" fill="#f0f6fc" fontFamily="ui-sans-serif, system-ui, sans-serif" textAnchor="middle">
              {district.language}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

const ISO_TREE = 14;
