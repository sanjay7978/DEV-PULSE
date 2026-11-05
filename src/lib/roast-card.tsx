import type { RoastLine } from "@/lib/roast";

/** The Roast or toast share image (Satori): hex colours, and every div is a flex box. */
export const ROAST_CARD_SIZE = { width: 1200, height: 630 };

const BG = "#010409";
const FG = "#e6edf3";
const MUTED = "#9198a1";
const TINT = { roast: "#ff7b72", toast: "#e3b341" } as const;

/** A teardrop flame for a roast, a burst of dots for a toast: shapes, not glyphs, so no font is needed. */
function Mark({ mode }: { mode: RoastLine["mode"] }) {
  const tint = TINT[mode];
  if (mode === "roast") {
    return (
      <div style={{ display: "flex", width: 84, height: 84, alignItems: "center", justifyContent: "center" }}>
        <div style={{ display: "flex", width: 56, height: 56, background: `linear-gradient(135deg, #e3b341, ${tint})`, borderRadius: "50% 0 50% 50%", transform: "rotate(-45deg)", alignItems: "center", justifyContent: "center" }}>
          <div style={{ display: "flex", width: 22, height: 22, background: "#ffd88a", borderRadius: "50% 0 50% 50%" }} />
        </div>
      </div>
    );
  }
  const dots = [0, 45, 90, 135, 180, 225, 270, 315];
  return (
    <div style={{ display: "flex", position: "relative", width: 84, height: 84 }}>
      {dots.map((angle, index) => (
        <div
          key={angle}
          style={{
            display: "flex",
            position: "absolute",
            left: 38 + Math.cos((angle * Math.PI) / 180) * 32,
            top: 38 + Math.sin((angle * Math.PI) / 180) * 32,
            width: 9,
            height: 9,
            borderRadius: 5,
            background: index % 2 === 0 ? tint : "#56d364",
          }}
        />
      ))}
      <div style={{ display: "flex", position: "absolute", left: 27, top: 27, width: 30, height: 30, borderRadius: 15, background: tint }} />
    </div>
  );
}

export function RoastCard({ line, username }: { line: RoastLine | null; username: string }) {
  const mode = line?.mode ?? "roast";
  const tint = TINT[mode];
  const text = line ? `“${line.text}”` : "Roast or toast: one line about a developer, with the receipts.";
  const size = text.length > 110 ? 50 : text.length > 70 ? 58 : 66;
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: BG, color: FG, fontFamily: "sans-serif", padding: "52px 64px", position: "relative" }}>
      <div style={{ display: "flex", position: "absolute", left: 300, top: -360, width: 760, height: 760, borderRadius: 380, background: `radial-gradient(circle, ${tint}55, transparent 65%)` }} />
      <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
        <Mark mode={mode} />
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 26, fontWeight: 700, color: tint, letterSpacing: 4 }}>{mode === "roast" ? "ROAST" : "TOAST"}</div>
          <div style={{ display: "flex", fontSize: 26, color: MUTED }}>{`@${username.slice(0, 39)}`}</div>
        </div>
      </div>
      <div style={{ display: "flex", flex: 1, alignItems: "center", fontSize: size, fontWeight: 700, lineHeight: 1.2, letterSpacing: -1 }}>{text}</div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", borderTop: "2px solid #30363d", paddingTop: 20 }}>
        <div style={{ display: "flex", fontSize: 22, color: MUTED, maxWidth: 860 }}>{line ? (line.receipt.length > 72 ? `${line.receipt.slice(0, 71)}…` : line.receipt) : ""}</div>
        <div style={{ display: "flex", fontSize: 26, fontWeight: 700, color: "#3fb950" }}>DevPulse</div>
      </div>
    </div>
  );
}
