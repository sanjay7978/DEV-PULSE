/**
 * Draws the README's own artwork into docs/readme/ from the real engine, so
 * the pictures can't claim numbers the code doesn't produce:
 *
 * - hero.svg: the constellation of the landing-page sample report
 * - attacks-{light,dark}.svg: the adversarial fixtures, scored
 *
 * No network, database or keys. Run `npm run readme:art` after a scoring change.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { ATTACK_PROFILES, NOW, provenRepo, thinProfile } from "../src/engine/__tests__/fixtures";

const { analyzeProfile, SCORING_VERSION } = await import("@/engine");
const { buildConstellation } = await import("@/lib/constellation");
const { escapeXml } = await import("@/lib/badge");
const { default: demoModule } = await import("../src/demo/demo-report");
type Report = Parameters<typeof buildConstellation>[0] & { score: number };
// tsx may wrap the default export of a CommonJS-resolved module once more.
const report = ((demoModule as unknown as { default?: Report }).default ?? demoModule) as Report;

const OUT = "docs/readme";
const SANS = `-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Noto Sans', Helvetica, Arial, sans-serif`;
const MONO = `ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, monospace`;
const round = (value: number) => Math.round(value * 10) / 10;

function hero(): string {
  const sky = buildConstellation(report);
  const colors = ["#56d364", "#58a6ff", "#e3b341", "#ff7b72", "#bc8cff"];
  const color = (index: number | null) => (index === null ? "#9198a1" : colors[index]);
  const byName = new Map(sky.stars.map((star) => [star.name, star]));

  const gradients = [0, 1, 2, 3, 4, null]
    .map((index) => `<radialGradient id="g${index ?? "x"}"><stop offset="0" stop-color="${color(index)}" stop-opacity=".5"/><stop offset="1" stop-color="${color(index)}" stop-opacity="0"/></radialGradient>`)
    .join("");
  const dots = sky.background
    .map((dot, index) => `<circle class="t" style="animation-delay:${round((index % 9) * 0.6)}s" cx="${round(dot.x)}" cy="${round(dot.y)}" r="${round(dot.r)}" fill="#e6edf3"/>`)
    .join("");
  const links = sky.links
    .map(({ from, to }) => [byName.get(from)!, byName.get(to)!])
    .map(([a, b]) => `<path d="M${round(a.x)} ${round(a.y)}L${round(b.x)} ${round(b.y)}" stroke="#e6edf3" stroke-opacity=".3" stroke-width="1.4"/>`)
    .join("");
  const stars = sky.stars
    .map((star) => {
      const at = `cx="${round(star.x)}" cy="${round(star.y)}"`;
      if (!star.counted) return `<circle ${at} r="${round(star.r * 0.7)}" fill="none" stroke="${color(star.color)}" stroke-opacity=".6" stroke-width="1.4" stroke-dasharray="3 4"/>`;
      const ring = star.tests ? `<circle ${at} r="${round(star.r + 5)}" fill="none" stroke="${color(star.color)}" stroke-width="1.6"/>` : "";
      return `<circle ${at} r="${round(star.r * 3)}" fill="url(#g${star.color ?? "x"})"/><circle ${at} r="${round(star.r * 0.62)}" fill="${color(star.color)}" fill-opacity="${round(0.55 + star.glow * 0.45)}"/>${ring}`;
    })
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 500" role="img" aria-labelledby="t">
<title id="t">DevPulse: read a GitHub profile the way an engineer would. Beside it, a developer's repositories drawn as stars.</title>
<style>.t{opacity:.35;animation:t 5s ease-in-out infinite}@keyframes t{50%{opacity:.08}}@media(prefers-reduced-motion:reduce){.t{animation:none}}</style>
<defs>${gradients}<clipPath id="c"><rect width="1200" height="500" rx="16"/></clipPath></defs>
<g clip-path="url(#c)"><rect width="1200" height="500" fill="#010409"/>
<g transform="translate(500 14) scale(.7)">${dots}${links}${stars}</g>
<g transform="translate(56 50) scale(1.25)"><g fill="#2ea043"><rect x="6" y="6" width="5.6" height="5.6" rx="1.4" fill="#196c2e"/><rect x="13.3" y="6" width="5.6" height="5.6" rx="1.4" fill="#56d364"/><rect x="20.6" y="6" width="5.6" height="5.6" rx="1.4" fill="#033a16"/><rect x="6" y="13.3" width="5.6" height="5.6" rx="1.4"/><rect x="13.3" y="13.3" width="5.6" height="5.6" rx="1.4" fill="#56d364"/><rect x="20.6" y="13.3" width="5.6" height="5.6" rx="1.4" fill="#196c2e"/><rect x="6" y="20.6" width="5.6" height="5.6" rx="1.4" fill="#033a16"/><rect x="13.3" y="20.6" width="5.6" height="5.6" rx="1.4"/><rect x="20.6" y="20.6" width="5.6" height="5.6" rx="1.4" fill="#56d364"/></g><path d="M3 17h6l2.5-6 4 11 3-8 1.5 3H29" fill="none" stroke="#e6edf3" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></g>
<text x="108" y="79" font-family="${SANS}" font-size="26" font-weight="600" fill="#e6edf3">DevPulse</text>
<g font-family="${SANS}" font-size="60" font-weight="650" letter-spacing="-1.8" fill="#f0f6fc"><text x="58" y="186">Read a GitHub</text><text x="58" y="254">profile the way an</text><text x="58" y="322">engineer would.</text></g>
<g font-family="${SANS}" font-size="25" fill="#9198a1"><text x="60" y="380">A 0–100 score with the evidence</text><text x="60" y="413">behind every point.</text></g>
<text x="1160" y="468" text-anchor="end" font-family="${MONO}" font-size="17" fill="#9198a1">${escapeXml(`@${report.profile.username}, ${sky.stars.length} repos, ${report.score}/100`)}</text>
</g></svg>
`;
}

const score = (input: Parameters<typeof analyzeProfile>[0]) => analyzeProfile(input, NOW).score;

function attacks(theme: "light" | "dark"): string {
  const ink = theme === "dark"
    ? { text: "#e6edf3", muted: "#9198a1", base: "#3d444d", trick: "#848d97", real: "#3fb950", line: "#30363d" }
    : { text: "#1f2328", muted: "#59636e", base: "#d1d9e0", trick: "#818b98", real: "#1a7f37", line: "#d1d9e0" };
  const baseline = score(thinProfile());
  const rows = [
    { label: "20 forks of serious projects", value: score(ATTACK_PROFILES.forks()) },
    { label: "CI on every repo, always failing", value: score(ATTACK_PROFILES.failingCi()) },
    { label: "Test folders with no tests in them", value: score(ATTACK_PROFILES.emptyTests()) },
    { label: "READMEs stuffed with buzzwords", value: score(ATTACK_PROFILES.stuffedReadmes()) },
    { label: "15 polished tutorial clones", value: score(ATTACK_PROFILES.tutorials()) },
    // The same project src/engine/__tests__/attacks.test.ts measures every trick against.
    { label: "One real, tested, released project", value: score(thinProfile([...thinProfile().repos, provenRepo("real-project", { releases: 1, earlyAuthoredCommits: 10 })])), real: true },
  ];
  const left = 440;
  const unit = 17;
  const top = 92;
  const step = 52;
  const bottom = top + rows.length * step;
  const bars = rows
    .map(({ label, value, real }, index) => {
      const y = top + index * step;
      const gain = value - baseline;
      const start = left + baseline * unit + 2;
      const width = gain * unit - 2;
      const end = left + value * unit;
      const bar = gain > 0 ? `<path d="M${start} ${y}h${width - 4}a4 4 0 0 1 4 4v16a4 4 0 0 1-4 4h-${width - 4}z" fill="${real ? ink.real : ink.trick}"/>` : "";
      return `<text x="${left - 20}" y="${y + 19}" text-anchor="end" font-size="21" font-weight="${real ? 600 : 400}" fill="${ink.text}">${escapeXml(label)}</text><rect x="${left}" y="${y}" width="${baseline * unit}" height="24" fill="${ink.base}"/>${bar}<text x="${end + 14}" y="${y + 19}" font-size="21" font-weight="600" fill="${ink.text}">+${gain}<tspan dx="10" font-weight="400" fill="${ink.muted}">scores ${value}</tspan></text>`;
    })
    .join("\n");
  const description = rows.map(({ label, value }) => `${label}: plus ${value - baseline}, scores ${value}`).join(". ");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 ${bottom + 8}" role="img" aria-labelledby="t d" font-family="${SANS}">
<title id="t">Points each trick adds to a thin profile that scores ${baseline}</title><desc id="d">${escapeXml(description)}.</desc>
<text x="${left}" y="28" font-size="25" font-weight="600" fill="${ink.text}">Points added to a thin profile that scores ${baseline}</text>
<text x="${left}" y="60" font-size="18" fill="${ink.muted}">Synthetic test profiles, scoring version ${SCORING_VERSION}</text>
<path d="M${left - 0.5} ${top - 8}V${bottom - 16}" stroke="${ink.line}"/>
${bars}
</svg>
`;
}

mkdirSync(OUT, { recursive: true });
writeFileSync(`${OUT}/hero.svg`, hero());
for (const theme of ["light", "dark"] as const) writeFileSync(`${OUT}/attacks-${theme}.svg`, attacks(theme));
console.log(`Wrote ${OUT}/hero.svg and attacks-{light,dark}.svg (scoring ${SCORING_VERSION})`);
