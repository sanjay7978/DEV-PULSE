"use client";

import { useEffect, useRef } from "react";
import { prefersReducedMotion } from "@/lib/use-in-view";
import { cn } from "@/lib/utils";

export type OrbMode = "idle" | "speaking" | "listening" | "thinking";

const COLORS: Record<OrbMode, [string, string]> = {
  idle: ["var(--star-2)", "var(--star-5)"],
  speaking: ["var(--star-2)", "var(--star-5)"],
  listening: ["var(--star-1)", "var(--star-2)"],
  thinking: ["var(--star-5)", "var(--star-3)"],
};

/**
 * The interviewer: a glowing orb that breathes when idle, ripples with the
 * interviewer's words and with your voice. `level` (0–1) is read every frame
 * from a ref, so the orb moves without re-rendering anything. Under reduced
 * motion it stays still, and off screen (the closed dialog it lives in is
 * always mounted) it asks for no frames at all.
 */
export function Orb({ mode, level, size = 220, className }: { mode: OrbMode; level: React.RefObject<number>; size?: number; className?: string }) {
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = root.current;
    if (!element || prefersReducedMotion()) return;
    let frame = 0;
    let smooth = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = (now - start) / 1_000;
      const target = mode === "idle" ? 0.08 + 0.05 * Math.sin(t * 1.6) : mode === "thinking" ? 0.15 + 0.1 * Math.sin(t * 4) : level.current;
      smooth += (target - smooth) * 0.18;
      element.style.setProperty("--level", smooth.toFixed(3));
      for (let ring = 0; ring < 3; ring += 1) {
        element.style.setProperty(`--wobble-${ring}`, (Math.sin(t * (1.3 + ring * 0.7) + ring * 2) * smooth).toFixed(3));
      }
      // Speech levels decay on their own between words.
      if (mode === "speaking") level.current *= 0.92;
      frame = requestAnimationFrame(tick);
    };
    const visibility = new IntersectionObserver((entries) => {
      cancelAnimationFrame(frame);
      if (entries.at(-1)?.isIntersecting) frame = requestAnimationFrame(tick);
    });
    visibility.observe(element);
    return () => {
      visibility.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [mode, level]);

  const [a, b] = COLORS[mode];
  return (
    <div
      ref={root}
      aria-hidden="true"
      className={cn("relative grid place-items-center", className)}
      style={{ width: size, height: size, ["--level" as string]: 0, ["--wobble-0" as string]: 0, ["--wobble-1" as string]: 0, ["--wobble-2" as string]: 0 }}
      data-mode={mode}
    >
      <div
        className="absolute inset-0 rounded-full blur-2xl transition-[background] duration-700"
        style={{ background: `radial-gradient(circle, ${a}, transparent 62%)`, opacity: "calc(0.35 + var(--level) * 0.6)", transform: "scale(calc(1 + var(--level) * 0.35))" }}
      />
      {[0, 1, 2].map((ring) => (
        <div
          key={ring}
          className="absolute rounded-full border"
          style={{
            inset: `${14 + ring * 9}%`,
            borderColor: ring === 1 ? b : a,
            opacity: `calc(0.25 + var(--level) * ${0.5 - ring * 0.1})`,
            transform: `scale(calc(1 + var(--wobble-${ring}) * ${0.22 - ring * 0.05})) rotate(${ring * 40}deg)`,
          }}
        />
      ))}
      <div
        className={cn("orb-core absolute rounded-full", mode === "thinking" && "orb-spin")}
        style={{
          inset: "30%",
          background: `conic-gradient(from 0deg, ${a}, ${b}, ${a})`,
          boxShadow: `0 0 60px -10px ${a}`,
          transform: "scale(calc(0.92 + var(--level) * 0.3))",
        }}
      />
      <div className="absolute rounded-full bg-night/30 blur-md" style={{ inset: "38%" }} />
    </div>
  );
}
