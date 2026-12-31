import { scoreBand } from "@/lib/score-level";

/**
 * SVG badges for READMEs. Two styles: a shields.io-style "flat" pill and a
 * "card" with the score and category bars. Pure string building: every
 * dynamic value is XML-escaped, and text widths are estimated from a
 * per-character table because there's no font metrics API on the server.
 */

export type BadgeStyle = "flat" | "card";
export type BadgeTheme = "light" | "dark";

export interface BadgeComponent {
  label: string;
  score: number;
  max: number;
}

export interface BadgeInput {
  username: string;
  /** null when the profile hasn't been analyzed yet. */
  score: number | null;
  /** Category (or role component) breakdown for the card style. */
  components?: BadgeComponent[];
  /** Set for role-weighted scores, e.g. "Backend". */
  roleLabel?: string;
  /** Set when the score comes from an incomplete read, e.g. "Partial read, 50–58". */
  caption?: string | null;
  style: BadgeStyle;
  theme: BadgeTheme;
}

/** GitHub's own palettes, so badges and README cards sit naturally on a profile. */
const PALETTE = {
  light: { background: "#ffffff", border: "#d1d9e0", text: "#1f2328", muted: "#59636e", track: "#eff2f5", accent: "#1a7f37", accentText: "#ffffff" },
  dark: { background: "#0d1117", border: "#30363d", text: "#e6edf3", muted: "#9198a1", track: "#21262d", accent: "#3fb950", accentText: "#0d1117" },
} as const;

const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";
const FLAT_FONT = "Verdana,Geneva,DejaVu Sans,sans-serif";

export function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[char] ?? char);
}

// Approximate advance widths for 11px Verdana; good enough to size a pill.
const NARROW = new Set("iljtfrI.,:;!|'() ");
const WIDE = new Set("mwMW@%");
export function textWidth(text: string, fontSize = 11): number {
  let width = 0;
  for (const char of text) {
    width += NARROW.has(char) ? 3.9 : WIDE.has(char) ? 10.5 : /[A-Z0-9]/.test(char) ? 7.6 : 6.8;
  }
  return Math.ceil((width * fontSize) / 11);
}

function flat({ username, score, roleLabel, caption, theme }: BadgeInput): string {
  const colors = PALETTE[theme];
  const label = roleLabel ? `DevPulse · ${roleLabel}` : "DevPulse";
  const value = score === null ? "not analyzed" : `${score}/100${caption ? " (partial)" : ""}`;
  const left = textWidth(label) + 20;
  const right = textWidth(value) + 20;
  const width = left + right;
  const valueFill = score === null ? "#8b9098" : colors.accent;
  const valueText = score === null ? "#ffffff" : colors.accentText;
  const title = score === null ? `DevPulse: @${username} not analyzed yet` : `DevPulse score for @${username}: ${score} out of 100${roleLabel ? ` (${roleLabel})` : ""}`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="20" role="img" aria-label="${escapeXml(title)}">
<title>${escapeXml(title)}</title>
<clipPath id="r"><rect width="${width}" height="20" rx="3"/></clipPath>
<g clip-path="url(#r)">
<rect width="${left}" height="20" fill="#24292f"/>
<rect x="${left}" width="${right}" height="20" fill="${valueFill}"/>
</g>
<g font-family="${FLAT_FONT}" font-size="11" text-anchor="middle">
<text x="${left / 2}" y="14" fill="#ffffff">${escapeXml(label)}</text>
<text x="${left + right / 2}" y="14" fill="${valueText}" font-weight="bold">${escapeXml(value)}</text>
</g>
</svg>`;
}

function card({ username, score, components = [], roleLabel, theme, caption }: BadgeInput): string {
  const colors = PALETTE[theme];
  const width = 520;
  const rows = components.slice(0, 6);
  const height = Math.max(140, 34 + rows.length * 20 + 20);
  const title = score === null ? `DevPulse: @${username} not analyzed yet` : `DevPulse score for @${username}: ${score} out of 100`;

  // Long usernames are squeezed to fit the left column instead of running into the bars.
  const fit = score !== null && textWidth(`@${username}`, 16) > 148 ? ' textLength="148" lengthAdjust="spacingAndGlyphs"' : "";
  const header = `<text x="20" y="30" font-size="11" fill="${colors.muted}" letter-spacing="1.2">DEVPULSE AI${roleLabel ? ` · ${escapeXml(roleLabel.toUpperCase())}` : ""}</text>
<text x="20" y="54" font-size="16" font-weight="600" fill="${colors.text}"${fit}>@${escapeXml(username)}</text>`;

  if (score === null) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="110" viewBox="0 0 ${width} 110" role="img" aria-label="${escapeXml(title)}">
<title>${escapeXml(title)}</title>
<rect x="0.5" y="0.5" width="${width - 1}" height="109" rx="10" fill="${colors.background}" stroke="${colors.border}"/>
<g font-family="${SANS}">${header}
<text x="20" y="82" font-size="12" fill="${colors.muted}">Not analyzed yet. Generate a report on DevPulse to show a score here.</text>
</g>
</svg>`;
  }

  // Two columns: identity and score on the left, one row per category on the right.
  const labelX = 196;
  const barX = 336;
  const barWidth = 120;
  const firstRow = (height - (rows.length - 1) * 20) / 2;
  const bars = rows
    .map((component, index) => {
      const y = firstRow + index * 20;
      const fraction = component.max > 0 ? Math.max(0, Math.min(1, component.score / component.max)) : 0;
      return `<text x="${labelX}" y="${y + 4}" font-size="11" fill="${colors.muted}">${escapeXml(component.label)}</text>
<rect x="${barX}" y="${y - 3}" width="${barWidth}" height="6" rx="3" fill="${colors.track}"/>
<rect x="${barX}" y="${y - 3}" width="${Math.max(3, Math.round(fraction * barWidth))}" height="6" rx="3" fill="${colors.accent}"/>
<text x="${barX + barWidth + 10}" y="${y + 4}" font-size="11" fill="${colors.text}" font-family="ui-monospace,SFMono-Regular,Menlo,monospace">${escapeXml(`${Math.round(component.score)}/${component.max}`)}</text>`;
    })
    .join("\n");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(title)}">
<title>${escapeXml(title)}</title>
<rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="10" fill="${colors.background}" stroke="${colors.border}"/>
<line x1="176" y1="20" x2="176" y2="${height - 20}" stroke="${colors.border}"/>
<g font-family="${SANS}">${header}
<text x="20" y="${height - 40}" font-size="40" font-weight="600" fill="${colors.accent}">${score}<tspan font-size="14" fill="${colors.muted}" font-weight="400" dx="4">/100</tspan></text>
<text x="20" y="${height - 20}" font-size="11" fill="${colors.muted}">${escapeXml(caption ?? scoreBand(score))}</text>
${bars}
</g>
</svg>`;
}

export function renderBadge(input: BadgeInput): string {
  return input.style === "card" ? card(input) : flat(input);
}
