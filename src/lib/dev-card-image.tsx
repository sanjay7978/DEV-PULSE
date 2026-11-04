import type { Constellation } from "@/lib/constellation";
import type { DevCard, RarityTier } from "@/lib/dev-card";

/**
 * The developer card as a PNG for `next/og` (Satori): a 1080×1512 card to
 * download, and a 1200×630 link preview with the same card beside its
 * caption. Satori needs `display: flex` on every div and can't read CSS
 * variables or blend modes, so tokens are repeated as hex and the holo foil
 * is a static gradient.
 */

export const CARD_SIZE = { width: 1080, height: 1512 };
export const CARD_PREVIEW_SIZE = { width: 1200, height: 630 };

const NIGHT = "#0d1117";
const INK = "#e6edf3";
const MUTED = "#9198a1";
const STARS = ["#56d364", "#58a6ff", "#e3b341", "#ff7b72", "#bc8cff"];
const OTHER = "#9198a1";
const TIER: Record<RarityTier, string> = { common: "#9198a1", uncommon: "#56d364", rare: "#58a6ff", epic: "#bc8cff", legendary: "#e3b341" };

const starHex = (color: number | null) => (color === null ? OTHER : (STARS[color] ?? OTHER));

/** A small diamond, drawn rather than typed: Satori's default font has no ★ or ◆. */
function Gem({ color, size, margin }: { color: string; size: number; margin: number }) {
  return <div style={{ display: "flex", width: size, height: size, marginRight: margin, backgroundColor: color, transform: "rotate(45deg)" }} />;
}

function Sky({ sky, width, height }: { sky: Constellation; width: number; height: number }) {
  const byName = new Map(sky.stars.map((star) => [star.name, star]));
  return (
    <svg width={width} height={height} viewBox={`0 0 ${sky.width} ${sky.height}`}>
      {sky.background.map((dot, index) => (
        <circle key={`b${index}`} cx={dot.x} cy={dot.y} r={dot.r} fill={INK} fillOpacity={0.3} />
      ))}
      {sky.links.map((link) => {
        const from = byName.get(link.from);
        const to = byName.get(link.to);
        return from && to ? <line key={`${link.from}-${link.to}`} x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke={INK} strokeOpacity={0.25} strokeWidth={1.5} /> : null;
      })}
      {sky.stars.map((star) => (
        <circle key={`g${star.name}`} cx={star.x} cy={star.y} r={star.r * 3.2} fill={starHex(star.color)} fillOpacity={0.18} />
      ))}
      {sky.stars.map((star) => (
        <circle key={star.name} cx={star.x} cy={star.y} r={star.r} fill={starHex(star.color)} />
      ))}
    </svg>
  );
}

/**
 * The avatar as a data URL, so Satori never fetches it itself: a slow or
 * blocked avatar host leaves the avatar out instead of failing the image.
 */
export async function avatarDataUrl(url: string, timeoutMs = 3_000): Promise<string | null> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    const type = response.headers.get("content-type") ?? "";
    if (!response.ok || !type.startsWith("image/")) return null;
    const bytes = Buffer.from(await response.arrayBuffer());
    return bytes.length > 0 && bytes.length < 1_000_000 ? `data:${type};base64,${bytes.toString("base64")}` : null;
  } catch {
    return null;
  }
}

/** The card itself, drawn at `width` (height is 7/5 of it); sizes scale from 1080. */
function Card({ card, sky, width, avatar }: { card: DevCard; sky: Constellation; width: number; avatar: string | null }) {
  const u = width / 100;
  const tier = TIER[card.rarity.tier];
  const typeColor = card.type ? starHex(card.type.color) : OTHER;
  const artWidth = width - u * 11.2;
  return (
    <div
      style={{
        display: "flex",
        width,
        height: (width * 7) / 5,
        padding: u * 1.6,
        borderRadius: u * 4.5,
        background: `linear-gradient(145deg, ${tier}, #11151c 42%, ${tier} 72%, #ffffff)`,
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          flex: 1,
          borderRadius: u * 3.2,
          padding: u * 4,
          color: INK,
          background: `radial-gradient(120% 60% at 50% 0%, ${tier}3d, ${NIGHT} 62%)`,
          backgroundColor: NIGHT,
        }}
      >
        <div style={{ display: "flex", alignItems: "flex-start" }}>
          <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", fontSize: u * 6.4, fontWeight: 700 }}>{card.name}</div>
            <div style={{ display: "flex", fontSize: u * 3.4, color: MUTED }}>@{card.username}</div>
          </div>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              width: u * 16,
              height: u * 16,
              borderRadius: u * 8,
              background: tier,
              color: NIGHT,
            }}
          >
            <div style={{ display: "flex", fontSize: u * 7, fontWeight: 700, lineHeight: 1 }}>{card.score}</div>
            <div style={{ display: "flex", fontSize: u * 2.4, fontWeight: 700 }}>SCORE</div>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", marginTop: u * 2, fontSize: u * 3.2, fontWeight: 600 }}>
          {card.type && (
            <div style={{ display: "flex", alignItems: "center", border: `${u * 0.3}px solid ${typeColor}`, color: typeColor, borderRadius: u * 4, padding: `${u * 0.5}px ${u * 2}px`, marginRight: u * 2 }}>
              {card.type.language}
            </div>
          )}
          <div style={{ display: "flex" }}>{card.role}</div>
          <div style={{ display: "flex", color: MUTED, marginLeft: u * 2 }}>· {card.archetype}</div>
        </div>

        <div style={{ display: "flex", position: "relative", marginTop: u * 2.6, width: artWidth, height: (artWidth * 9) / 16, borderRadius: u * 2.4, border: `${u * 0.2}px solid ${tier}88`, overflow: "hidden", backgroundColor: NIGHT }}>
          <Sky sky={sky} width={artWidth} height={(artWidth * 9) / 16} />
          {/* eslint-disable-next-line @next/next/no-img-element -- Satori renders plain <img>. */}
          {avatar && <img src={avatar} alt="" width={u * 14} height={u * 14} style={{ position: "absolute", left: u * 2.4, bottom: u * 2.4, borderRadius: u * 7, border: `${u * 0.8}px solid ${tier}` }} />}
        </div>

        <div style={{ display: "flex", flexDirection: "column", marginTop: u * 3 }}>
          {card.stats.map((stat) => (
            <div key={stat.id} style={{ display: "flex", alignItems: "center", fontSize: u * 2.8, marginBottom: u * 1.1 }}>
              <div style={{ display: "flex", width: u * 8, color: MUTED, fontWeight: 700 }}>{stat.short}</div>
              <div style={{ display: "flex", flex: 1, height: u * 1.6, borderRadius: u, backgroundColor: "#ffffff1a" }}>
                <div style={{ display: "flex", width: `${stat.value}%`, height: "100%", borderRadius: u, backgroundColor: tier }} />
              </div>
              <div style={{ display: "flex", width: u * 6, justifyContent: "flex-end", fontWeight: 700 }}>{stat.value}</div>
            </div>
          ))}
        </div>

        <div style={{ display: "flex", flexDirection: "column", marginTop: u * 1.6, paddingTop: u * 2.4, borderTop: "1px solid #ffffff1a", fontSize: u * 3.1 }}>
          {card.abilities.map((ability) => (
            <div key={ability.name} style={{ display: "flex", marginBottom: u * 1.2 }}>
              <div style={{ display: "flex", color: tier, marginRight: u * 1.6 }}>⚡</div>
              <div style={{ display: "flex", fontWeight: 600, flex: 1 }}>{ability.name}</div>
              <div style={{ display: "flex", color: MUTED }}>
                in {ability.repos} repo{ability.repos === 1 ? "" : "s"}
              </div>
            </div>
          ))}
          {card.signature && (
            <div style={{ display: "flex", alignItems: "center" }}>
              <Gem color={tier} size={u * 2.2} margin={u * 2.4} />
              <div style={{ display: "flex", flex: 1 }}>{card.signature.name}</div>
              <div style={{ display: "flex", color: MUTED }}>
                {[card.signature.tests && "tests", card.signature.ci && "CI", `${card.signature.commits} commits`].filter(Boolean).join(" · ")}
              </div>
            </div>
          )}
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "auto", paddingTop: u * 2.4, fontSize: u * 2.6 }}>
          <div style={{ display: "flex", alignItems: "center", color: tier, fontWeight: 700, letterSpacing: u * 0.2 }}>
            <Gem color={tier} size={u * 2.4} margin={u * 1.8} />
            {card.rarity.label.toUpperCase()}
          </div>
          <div style={{ display: "flex", color: MUTED }}>
            Card ID {card.cardId} · {card.year} · DevPulse
          </div>
        </div>
      </div>
    </div>
  );
}

/** The downloadable card. */
export function DevCardImage({ card, sky, avatar }: { card: DevCard; sky: Constellation; avatar: string | null }) {
  return (
    <div style={{ display: "flex", width: "100%", height: "100%", backgroundColor: NIGHT, fontFamily: "sans-serif" }}>
      <Card card={card} sky={sky} width={CARD_SIZE.width} avatar={avatar} />
    </div>
  );
}

/** The link preview: the card on the left, a caption on the right. */
export function DevCardPreview({ card, sky, avatar }: { card: DevCard; sky: Constellation; avatar: string | null }) {
  const tier = TIER[card.rarity.tier];
  return (
    <div style={{ display: "flex", width: "100%", height: "100%", alignItems: "center", padding: 40, backgroundColor: NIGHT, color: INK, fontFamily: "sans-serif" }}>
      <Card card={card} sky={sky} width={390} avatar={avatar} />
      <div style={{ display: "flex", flexDirection: "column", marginLeft: 56, flex: 1 }}>
        <div style={{ display: "flex", fontSize: 26, color: MUTED }}>DevPulse developer card</div>
        <div style={{ display: "flex", fontSize: 64, fontWeight: 700, marginTop: 12, lineHeight: 1.05 }}>{card.name}</div>
        <div style={{ display: "flex", fontSize: 40, marginTop: 20, color: tier, fontWeight: 700 }}>
          {card.rarity.label} · {card.score}/100
        </div>
        <div style={{ display: "flex", fontSize: 26, marginTop: 16, color: MUTED }}>{card.rarity.reason}</div>
        <div style={{ display: "flex", fontSize: 24, marginTop: 36, color: MUTED }}>Every stat comes from public code.</div>
      </div>
    </div>
  );
}
