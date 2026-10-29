/** Small helpers so every slide is a pure function of its progress (0 → 1). */

export const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/** Progress through the [start, end] part of the slide, 0 → 1. */
export const span = (progress: number, start: number, end: number) => clamp01((progress - start) / (end - start));

export const easeOut = (t: number) => 1 - (1 - t) ** 3;
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
/** Overshoots a little, then settles: for things that pop in. */
export const easeBack = (t: number) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;

/** Fades and lifts an element in during [start, start + length]. */
export function rise(progress: number, start: number, length = 0.12): React.CSSProperties {
  const t = easeOut(span(progress, start, start + length));
  return { opacity: t, transform: `translateY(${(1 - t) * 18}px)` };
}

/** A tiny deterministic random generator (mulberry32) seeded from a string. */
export function seeded(seed: string): () => number {
  let state = 2166136261;
  for (let index = 0; index < seed.length; index += 1) state = Math.imul(state ^ seed.charCodeAt(index), 16777619);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const STAR_COLORS = ["var(--star-1)", "var(--star-2)", "var(--star-3)", "var(--star-4)", "var(--star-5)"];
