import { Flame } from "lucide-react";
import { createElement, type ReactNode } from "react";
import { ACHIEVEMENT_ICONS } from "@/components/achievements/medallion";
import { type AchievementIcon, achievements, achievementSummary, type Tier, TIER_NAMES } from "@/lib/achievements";
import { escapeXml, textWidth } from "@/lib/badge";
import { contributionWeeks, type Level } from "@/lib/contribution-levels";
import { devCard, type RarityTier } from "@/lib/dev-card";
import { activeTime } from "@/lib/headline-facts";
import type { AnalysisResult } from "@/lib/schemas";
import { formatDay, wrappedStats } from "@/lib/wrapped";

/**
 * README cards: animated SVG cards for a GitHub profile README, built from
 * the stored report (no GitHub or AI calls per view). Pure string building:
 * every dynamic value is XML-escaped. Motion is CSS inside the SVG, which
 * GitHub renders in <img>, and it stops under prefers-reduced-motion.
 */

export const README_CARD_KINDS = ["stats", "streak", "skills", "badges"] as const;
export type ReadmeCardKind = (typeof README_CARD_KINDS)[number];
export type ReadmeCardTheme = "dark" | "light" | "transparent";

export function isReadmeCardKind(value: string): value is ReadmeCardKind {
  return (README_CARD_KINDS as readonly string[]).includes(value);
}

export const README_CARD_SIZE = { width: 495, height: 195 };

/** GitHub's own palettes; "transparent" uses mid-tones that read on both. */
const PALETTES: Record<ReadmeCardTheme, { background: string; border: string; text: string; muted: string; track: string; accent: string }> = {
  dark: { background: "#0d1117", border: "#30363d", text: "#e6edf3", muted: "#9198a1", track: "#21262d", accent: "#3fb950" },
  light: { background: "#ffffff", border: "#d1d9e0", text: "#1f2328", muted: "#59636e", track: "#eff2f5", accent: "#1a7f37" },
  transparent: { background: "none", border: "#7d859066", text: "#7d8590", muted: "#7d8590", track: "#7d859033", accent: "#2ea043" },
};
const CONTRIB: Record<ReadmeCardTheme, string[]> = {
  dark: ["#151b23", "#033a16", "#196c2e", "#2ea043", "#56d364"],
  light: ["#eff2f5", "#aceebb", "#4ac26b", "#2da44e", "#116329"],
  transparent: ["#7d859022", "#2ea04355", "#2ea04388", "#2ea043bb", "#2ea043"],
};
const LANGUAGE_COLORS = ["#58a6ff", "#56d364", "#e3b341", "#ff7b72", "#bc8cff"];
const RARITY: Record<RarityTier, string> = { common: "#9198a1", uncommon: "#3fb950", rare: "#58a6ff", epic: "#bc8cff", legendary: "#e3b341" };
/** Readable tier names on both light and dark backgrounds. */
const TIER_TEXT: Record<Tier, string> = { 0: "#9198a1", 1: "#c27a3a", 2: "#8b949e", 3: "#d29922", 4: "#58a6ff" };
const METAL: Record<Tier, [string, string]> = { 0: ["#3d444d", "#21262d"], 1: ["#f6c99a", "#8a4f1f"], 2: ["#ffffff", "#7c8592"], 3: ["#fff4b8", "#b8860b"], 4: ["#ffffff", "#6f8fb3"] };

const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";
const MONO = "ui-monospace,SFMono-Regular,Menlo,monospace";

export interface ReadmeCardData {
  username: string;
  name: string;
  score: number;
  rarity: { tier: RarityTier; label: string };
  level: string;
  points: number;
  maxPoints: number;
  unlocked: number;
  totalBadges: number;
  originalRepos: number;
  technologies: number;
  active: { value: number; of: number; unit: string } | null;
  streak: { longest: number; start: string | null; end: string | null; current: number; total: number; from: string | null; to: string | null };
  strip: Level[][] | null;
  skills: Array<{ name: string; repos: number }>;
  languages: Array<{ name: string; share: number }>;
  badges: Array<{ name: string; tier: Tier; icon: AchievementIcon }>;
}

export type ReadmeReport = Pick<
  AnalysisResult,
  "profile" | "score" | "scoring" | "technologies" | "languageShare" | "projects" | "activity" | "repoStats" | "repositories" | "meta" | "skillCoverage"
>;

/** Every number the cards show, gathered once from the report. */
export function readmeCardData(report: ReadmeReport): ReadmeCardData {
  const card = devCard(report);
  const badges = achievements(report);
  const summary = achievementSummary(badges);
  const wrapped = wrappedStats(report);
  const strong = report.technologies.filter((technology) => technology.strength === "strong" && technology.category !== "language");
  const languageTotal = card.types.reduce((sum, type) => sum + type.share, 0);
  return {
    username: report.profile.username,
    name: report.profile.name ?? report.profile.username,
    score: report.score,
    rarity: { tier: card.rarity.tier, label: card.rarity.label },
    level: summary.level,
    points: summary.points,
    maxPoints: summary.maxPoints,
    unlocked: summary.unlocked,
    totalBadges: summary.total,
    originalRepos: report.repoStats.original,
    technologies: strong.length,
    active: activeTime(report),
    streak: {
      longest: wrapped.longestStreak?.length ?? 0,
      start: wrapped.longestStreak?.start ?? null,
      end: wrapped.longestStreak?.end ?? null,
      current: wrapped.currentStreak,
      total: wrapped.total,
      from: wrapped.from,
      to: wrapped.to,
    },
    strip: report.activity && report.activity.days.length > 0 ? contributionWeeks(report.activity.days, 26) : null,
    skills: [...strong].sort((a, b) => b.repos.length - a.repos.length || a.name.localeCompare(b.name)).slice(0, 8).map((technology) => ({ name: technology.name, repos: technology.repos.length })),
    languages: languageTotal > 0 ? card.types.map((type) => ({ name: type.language, share: type.share })) : [],
    badges: [...badges]
      .filter((badge) => badge.tier > 0)
      .sort((a, b) => b.tier - a.tier || b.progress - a.progress || a.name.localeCompare(b.name))
      .slice(0, 6)
      .map((badge) => ({ name: badge.name, tier: badge.tier, icon: badge.icon })),
  };
}

// ---------------------------------------------------------------------------
// Shared pieces

const STYLE = `<style>
.f{font-family:${SANS}}.m{font-family:${MONO}}
@keyframes fade{from{opacity:0}}@keyframes rise{from{opacity:0;transform:translateY(6px)}}@keyframes grow{from{transform:scaleX(0)}}
@keyframes pop{0%{opacity:0;transform:scale(.5)}70%{transform:scale(1.12)}100%{opacity:1;transform:scale(1)}}
@keyframes flicker{0%,100%{transform:scale(1,1)}25%{transform:scale(.96,1.05)}50%{transform:scale(1.03,.97)}75%{transform:scale(.98,1.03)}}
.a-fade{animation:fade .6s ease-out both}.a-rise{animation:rise .6s cubic-bezier(.22,1,.36,1) both}
.a-grow{transform-box:fill-box;transform-origin:left center;animation:grow .9s cubic-bezier(.22,1,.36,1) both}
.a-pop{transform-box:fill-box;transform-origin:center;animation:pop .6s cubic-bezier(.34,1.56,.64,1) both}
.a-flame{transform-box:fill-box;transform-origin:center bottom;animation:flicker 1.6s ease-in-out infinite}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
</style>`;

function frame(theme: ReadmeCardTheme, title: string, body: string): string {
  const colors = PALETTES[theme];
  const { width, height } = README_CARD_SIZE;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(title)}">
<title>${escapeXml(title)}</title>
${STYLE}
<rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="10" fill="${colors.background}" stroke="${colors.border}"/>
${body}
</svg>`;
}

/** The DevPulse mark: a tiny 3×3 contribution grid. */
function mark(x: number, y: number, theme: ReadmeCardTheme): string {
  const levels = [2, 4, 1, 3, 4, 2, 1, 3, 4];
  return levels.map((level, index) => `<rect x="${x + (index % 3) * 4}" y="${y + Math.floor(index / 3) * 4}" width="3" height="3" rx="0.6" fill="${CONTRIB[theme][level]}"/>`).join("");
}

function footer(theme: ReadmeCardTheme): string {
  const colors = PALETTES[theme];
  const { width, height } = README_CARD_SIZE;
  const label = "DevPulse · verified from code";
  const left = width - 16 - textWidth(label, 10) - 16;
  return `${mark(left, height - 21, theme)}<text x="${width - 16}" y="${height - 12}" text-anchor="end" class="f" font-size="10" fill="${colors.muted}">${label}</text>`;
}

/** SVG presentation attributes are kebab-case; others (viewBox) keep their camelCase. */
const KEBAB = /^(stroke|fill|clip|font|stop|text|marker|letter|word|dominant|alignment|vector|shape|pointer)[A-Z]/;

/**
 * Serializes an icon's element tree to SVG markup. Next.js doesn't allow
 * react-dom/server in route code, and lucide icons are plain elements with
 * no hooks, so walking the tree is enough.
 */
function toMarkup(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (Array.isArray(node)) return node.map(toMarkup).join("");
  if (typeof node !== "object") return escapeXml(String(node));
  if (!("type" in node)) return "";
  const { type, props } = node as { type: unknown; props: Record<string, unknown> & { children?: ReactNode } };
  if (typeof type === "function") return toMarkup((type as (props: unknown) => ReactNode)(props));
  if (type && typeof type === "object" && "render" in type) return toMarkup((type as { render: (props: unknown, ref: null) => ReactNode }).render(props, null));
  if (typeof type !== "string") return "";
  const attributes = Object.entries(props)
    .filter(([key, value]) => key !== "children" && value !== undefined && value !== null && value !== false)
    .map(([key, value]) => {
      const name = key === "className" ? "class" : KEBAB.test(key) ? key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`) : key;
      return ` ${name}="${escapeXml(String(value))}"`;
    })
    .join("");
  return `<${type}${attributes}>${toMarkup(props.children)}</${type}>`;
}

function icon(kind: AchievementIcon | "flame", x: number, y: number, size: number, color: string): string {
  const Icon = kind === "flame" ? Flame : ACHIEVEMENT_ICONS[kind];
  return toMarkup(createElement(Icon, { x, y, width: size, height: size, color, strokeWidth: 2.2, "aria-hidden": true }));
}

const fitText = (text: string, size: number, max: number) => (textWidth(text, size) > max ? ` textLength="${max}" lengthAdjust="spacingAndGlyphs"` : "");

// ---------------------------------------------------------------------------
// The cards

function stats(data: ReadmeCardData, theme: ReadmeCardTheme): string {
  const colors = PALETTES[theme];
  const radius = 46;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - data.score / 100);
  const rarity = RARITY[data.rarity.tier];
  const facts: Array<[string, string]> = [
    ["Original repos", String(data.originalRepos)],
    ["Technologies in code", String(data.technologies)],
    [data.active ? `Active ${data.active.unit}` : "Active weeks", data.active ? `${data.active.value}/${data.active.of}` : "—"],
    ["Badges unlocked", `${data.unlocked}/${data.totalBadges}`],
  ];
  const heading = `${data.name}'s DevPulse stats`;
  const body = `<style>@keyframes ring{from{stroke-dashoffset:${circumference.toFixed(1)}}}.a-ring{animation:ring 1.2s cubic-bezier(.22,1,.36,1) both}</style>
<g class="f">
<circle cx="88" cy="92" r="${radius}" fill="none" stroke="${colors.track}" stroke-width="9"/>
<circle class="a-ring" cx="88" cy="92" r="${radius}" fill="none" stroke="${rarity}" stroke-width="9" stroke-linecap="round" stroke-dasharray="${circumference.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}" transform="rotate(-90 88 92)"/>
<text x="88" y="98" text-anchor="middle" font-size="30" font-weight="700" fill="${colors.text}">${data.score}</text>
<text x="88" y="114" text-anchor="middle" font-size="10" fill="${colors.muted}">of 100</text>
<text x="88" y="164" text-anchor="middle" font-size="12" font-weight="700" fill="${rarity}" letter-spacing="1">${escapeXml(data.rarity.label.toUpperCase())}</text>
<text x="168" y="40" font-size="16" font-weight="600" fill="${colors.text}"${fitText(heading, 16, 300)}>${escapeXml(heading)}</text>
<text x="168" y="60" font-size="12" fill="${colors.muted}"><tspan fill="${colors.accent}" font-weight="600">${escapeXml(data.level)}</tspan> · ${data.points} / ${data.maxPoints} achievement points</text>
${facts
  .map(([label, value], index) => {
    const x = 168 + (index % 2) * 150;
    const y = 92 + Math.floor(index / 2) * 42;
    return `<g class="a-rise" style="animation-delay:${200 + index * 120}ms"><text x="${x}" y="${y}" font-size="11" fill="${colors.muted}">${escapeXml(label)}</text><text x="${x}" y="${y + 20}" font-size="18" font-weight="700" fill="${colors.text}">${escapeXml(value)}</text></g>`;
  })
  .join("\n")}
</g>
${footer(theme)}`;
  return frame(theme, `${heading}: score ${data.score} of 100, ${data.rarity.label}, ${data.level}`, body);
}

function streak(data: ReadmeCardData, theme: ReadmeCardTheme): string {
  const colors = PALETTES[theme];
  const range = data.streak.start && data.streak.end ? `${formatDay(data.streak.start)} – ${formatDay(data.streak.end, true)}` : "No streak yet";
  const period = data.streak.from && data.streak.to ? `${formatDay(data.streak.from, true)} – ${formatDay(data.streak.to, true)}` : "Last year";
  const column = (x: number, value: string, label: string, sub: string, accent = false) =>
    `<text x="${x}" y="70" text-anchor="middle" font-size="${accent ? 30 : 24}" font-weight="700" fill="${accent ? "#f78166" : colors.text}">${escapeXml(value)}</text>
<text x="${x}" y="92" text-anchor="middle" font-size="12" font-weight="600" fill="${colors.text}">${escapeXml(label)}</text>
<text x="${x}" y="108" text-anchor="middle" font-size="10" fill="${colors.muted}">${escapeXml(sub)}</text>`;

  let strip = "";
  if (data.strip) {
    const cell = 7;
    const gap = 2;
    const width = data.strip.length * (cell + gap) - gap;
    const left = (README_CARD_SIZE.width - width) / 2;
    strip = data.strip
      .map(
        (week, column) =>
          `<g class="a-fade" style="animation-delay:${column * 25}ms">${week
            .map((level, row) => `<rect x="${left + column * (cell + gap)}" y="${120 + row * (cell + gap)}" width="${cell}" height="${cell}" rx="1.5" fill="${CONTRIB[theme][level]}"/>`)
            .join("")}</g>`,
      )
      .join("");
  }

  const body = `<g class="f">
${column(90, data.streak.total.toLocaleString("en-US"), "Contributions", period)}
<line x1="168" y1="38" x2="168" y2="108" stroke="${colors.border}"/>
<g class="a-flame">${icon("flame", 233, 12, 26, "#f78166")}</g>
${column(247, `${data.streak.longest} days`, "Longest streak", range, true)}
<line x1="327" y1="38" x2="327" y2="108" stroke="${colors.border}"/>
${column(405, `${data.streak.current} days`, "Current streak", data.streak.current > 0 ? "and counting" : "start one today")}
</g>
${strip}`;
  return frame(theme, `${data.name}: longest streak ${data.streak.longest} days, ${data.streak.total} contributions in the last year`, body);
}

function skills(data: ReadmeCardData, theme: ReadmeCardTheme): string {
  const colors = PALETTES[theme];
  let x = 20;
  let y = 52;
  const pills = data.skills
    .map((skill, index) => {
      const label = `${skill.name}`;
      const count = `${skill.repos}`;
      const width = textWidth(label, 11) + textWidth(count, 10) + 26;
      if (x + width > README_CARD_SIZE.width - 20) {
        x = 20;
        y += 30;
      }
      const pill = `<g class="a-pop" style="animation-delay:${index * 70}ms"><rect x="${x}" y="${y - 15}" width="${width}" height="22" rx="11" fill="${colors.track}" stroke="${colors.border}"/><text x="${x + 10}" y="${y}" font-size="11" font-weight="600" fill="${colors.text}">${escapeXml(label)}</text><text x="${x + width - 10}" y="${y}" text-anchor="end" font-size="10" fill="${colors.muted}" class="m">${escapeXml(count)}</text></g>`;
      x += width + 8;
      return pill;
    })
    .join("\n");

  const barWidth = README_CARD_SIZE.width - 40;
  const total = data.languages.reduce((sum, language) => sum + language.share, 0) || 1;
  let offset = 20;
  const segments = data.languages
    .map((language, index) => {
      const width = (language.share / total) * barWidth;
      const segment = `<rect class="a-grow" style="animation-delay:${300 + index * 120}ms" x="${offset.toFixed(1)}" y="128" width="${Math.max(2, width - 2).toFixed(1)}" height="8" rx="3" fill="${LANGUAGE_COLORS[index % LANGUAGE_COLORS.length]}"/>`;
      offset += width;
      return segment;
    })
    .join("");
  let legendX = 20;
  const legend = data.languages
    .map((language, index) => {
      const text = `${language.name} ${language.share}%`;
      const item = `<circle cx="${legendX + 4}" cy="152" r="4" fill="${LANGUAGE_COLORS[index % LANGUAGE_COLORS.length]}"/><text x="${legendX + 12}" y="156" font-size="10.5" fill="${colors.muted}">${escapeXml(text)}</text>`;
      legendX += textWidth(text, 10.5) + 26;
      return item;
    })
    .join("");

  const body = `<g class="f">
<text x="20" y="28" font-size="14" font-weight="600" fill="${colors.text}">Skills proven in code <tspan font-size="11" font-weight="400" fill="${colors.muted}">· repos using each</tspan></text>
${pills || `<text x="20" y="56" font-size="12" fill="${colors.muted}">No technologies found in manifests or configs yet.</text>`}
${segments}
${legend}
</g>
${footer(theme)}`;
  return frame(theme, `${data.name}: skills proven in code: ${data.skills.map((skill) => skill.name).join(", ") || "none yet"}`, body);
}

const HEX = (cx: number, cy: number, r: number) =>
  [0, 1, 2, 3, 4, 5].map((corner) => {
    const angle = (Math.PI / 3) * corner - Math.PI / 2;
    return `${(cx + r * Math.cos(angle)).toFixed(1)},${(cy + r * Math.sin(angle)).toFixed(1)}`;
  }).join(" ");

function badges(data: ReadmeCardData, theme: ReadmeCardTheme): string {
  const colors = PALETTES[theme];
  const gradients = ([1, 2, 3, 4] as const)
    .map((tier) => `<linearGradient id="t${tier}" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${METAL[tier][0]}"/><stop offset="100%" stop-color="${METAL[tier][1]}"/></linearGradient>`)
    .join("");
  const slot = (README_CARD_SIZE.width - 40) / 6;
  const medals = data.badges
    .map((badge, index) => {
      const cx = 20 + slot * index + slot / 2;
      const name = badge.name;
      return `<g class="a-pop" style="animation-delay:${index * 110}ms">
<polygon points="${HEX(cx, 86, 27)}" fill="url(#t${badge.tier})"/>
<polygon points="${HEX(cx, 86, 21)}" fill="none" stroke="#ffffff" stroke-opacity="0.35"/>
${icon(badge.icon, cx - 10, 76, 20, badge.tier === 2 || badge.tier === 4 ? "#24324a" : "#ffffff")}
</g>
<text x="${cx}" y="134" text-anchor="middle" font-size="10" font-weight="600" fill="${colors.text}"${fitText(name, 10, slot - 6)}>${escapeXml(name)}</text>
<text x="${cx}" y="148" text-anchor="middle" font-size="9.5" fill="${TIER_TEXT[badge.tier]}">${TIER_NAMES[badge.tier]}</text>`;
    })
    .join("\n");
  const body = `<defs>${gradients}</defs>
<g class="f">
<text x="20" y="30" font-size="14" font-weight="600" fill="${colors.text}">Achievements <tspan font-size="11" font-weight="400" fill="${colors.muted}">· ${escapeXml(data.level)} · ${data.points} / ${data.maxPoints} pts</tspan></text>
${medals || `<text x="20" y="90" font-size="12" fill="${colors.muted}">No badges yet: they're earned from tests, CI, streaks and real projects.</text>`}
</g>
${footer(theme)}`;
  return frame(theme, `${data.name}: ${data.unlocked} of ${data.totalBadges} DevPulse badges, ${data.level}`, body);
}

export function renderReadmeCard(kind: ReadmeCardKind, data: ReadmeCardData, theme: ReadmeCardTheme): string {
  switch (kind) {
    case "stats":
      return stats(data, theme);
    case "streak":
      return streak(data, theme);
    case "skills":
      return skills(data, theme);
    case "badges":
      return badges(data, theme);
  }
}

/** For profiles nobody has analyzed yet: a calm card instead of a broken image. */
export function placeholderCard(kind: ReadmeCardKind, username: string, theme: ReadmeCardTheme): string {
  const colors = PALETTES[theme];
  const body = `<g class="f">
<text x="20" y="40" font-size="15" font-weight="600" fill="${colors.text}">@${escapeXml(username)}</text>
<text x="20" y="70" font-size="12" fill="${colors.muted}">Not analyzed on DevPulse yet.</text>
<text x="20" y="90" font-size="12" fill="${colors.muted}">Generate a report to show ${kind === "stats" ? "your stats" : kind === "streak" ? "your streak" : kind === "skills" ? "your skills" : "your badges"} here.</text>
</g>
${footer(theme)}`;
  return frame(theme, `DevPulse: @${username} not analyzed yet`, body);
}
