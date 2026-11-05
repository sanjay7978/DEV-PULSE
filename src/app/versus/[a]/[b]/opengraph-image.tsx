import { ImageResponse } from "next/og";
import { avatarDataUrl, TIER_HEX } from "@/lib/dev-card-image";
import type { Fighter } from "@/lib/versus";
import { loadBattle } from "@/lib/versus-battle";

export const runtime = "nodejs";
export const alt = "A DevPulse Versus battle: two developers, six rounds, decided by public code";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const BG = "#010409";
const FG = "#e6edf3";
const MUTED = "#9198a1";
const GREEN = "#3fb950";

function Side({ fighter, avatar, rounds, won, lost }: { fighter: Fighter; avatar: string | null; rounds: number; won: boolean; lost: boolean }) {
  const tier = TIER_HEX[fighter.card.rarity.tier];
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        width: 400,
        opacity: lost ? 0.6 : 1,
      }}
    >
      <div
        style={{
          display: "flex",
          width: 184,
          height: 184,
          borderRadius: 40,
          border: `6px solid ${tier}`,
          boxShadow: won ? `0 0 60px ${tier}` : "none",
          overflow: "hidden",
          background: "#161b22",
        }}
      >
        {avatar ? (
          <img src={avatar} width={172} height={172} alt="" style={{ width: 172, height: 172 }} />
        ) : (
          <div
            style={{
              display: "flex",
              width: 172,
              height: 172,
              alignItems: "center",
              justifyContent: "center",
              fontSize: 72,
              color: tier,
            }}
          >
            {fighter.username.slice(0, 1).toUpperCase()}
          </div>
        )}
      </div>
      <div
        style={{
          display: "flex",
          marginTop: 26,
          fontSize: 40,
          fontWeight: 700,
          color: FG,
          maxWidth: 400,
          overflow: "hidden",
        }}
      >
        {fighter.name.slice(0, 22)}
      </div>
      <div style={{ display: "flex", marginTop: 4, fontSize: 26, color: MUTED }}>@{fighter.username}</div>
      <div
        style={{
          display: "flex",
          marginTop: 18,
          alignItems: "center",
          gap: 14,
        }}
      >
        <div
          style={{
            display: "flex",
            fontSize: 26,
            color: tier,
            border: `2px solid ${tier}`,
            borderRadius: 999,
            padding: "4px 16px",
          }}
        >
          {fighter.card.rarity.label}
        </div>
        <div style={{ display: "flex", fontSize: 26, color: FG }}>{fighter.score}/100</div>
      </div>
      <div
        style={{
          display: "flex",
          marginTop: 18,
          height: 40,
          alignItems: "center",
        }}
      >
        {won ? (
          <div
            style={{
              display: "flex",
              fontSize: 26,
              fontWeight: 700,
              letterSpacing: 4,
              color: BG,
              background: GREEN,
              borderRadius: 8,
              padding: "4px 18px",
            }}
          >
            WINNER
          </div>
        ) : (
          <div style={{ display: "flex", fontSize: 24, color: MUTED }}>
            {rounds} {rounds === 1 ? "round" : "rounds"}
          </div>
        )}
      </div>
    </div>
  );
}

export default async function OpenGraphImage({ params }: { params: Promise<{ a: string; b: string }> }) {
  const { a, b } = await params;
  const battle = await loadBattle(a, b);
  if (battle.status !== "ok") {
    return new ImageResponse(
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: BG,
          color: FG,
          fontSize: 64,
          fontFamily: "sans-serif",
        }}
      >
        DevPulse Versus
      </div>,
      size,
    );
  }
  const { fighters, tally, winner } = battle.result;
  const avatars = await Promise.all(fighters.map((fighter) => avatarDataUrl(fighter.card.avatarUrl)));
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        background: BG,
        color: FG,
        fontFamily: "sans-serif",
        padding: "44px 56px",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          fontSize: 24,
          color: MUTED,
        }}
      >
        <div style={{ display: "flex", color: GREEN, fontWeight: 700 }}>DevPulse Versus</div>
        <div style={{ display: "flex" }}>6 rounds · decided by public code</div>
      </div>
      <div
        style={{
          display: "flex",
          flex: 1,
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <Side fighter={fighters[0]} avatar={avatars[0]} rounds={tally[0]} won={winner === 0} lost={winner === 1} />
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
          }}
        >
          <div
            style={{
              display: "flex",
              fontSize: 120,
              fontWeight: 900,
              fontStyle: "italic",
              color: GREEN,
              letterSpacing: -6,
            }}
          >
            VS
          </div>
          <div
            style={{
              display: "flex",
              fontSize: 48,
              fontWeight: 700,
              color: FG,
              marginTop: 6,
            }}
          >
            {tally[0]} – {tally[1]}
          </div>
          {tally[2] > 0 && (
            <div
              style={{
                display: "flex",
                fontSize: 22,
                color: MUTED,
                marginTop: 4,
              }}
            >
              {tally[2]} drawn
            </div>
          )}
        </div>
        <Side fighter={fighters[1]} avatar={avatars[1]} rounds={tally[1]} won={winner === 1} lost={winner === 0} />
      </div>
    </div>,
    size,
  );
}
