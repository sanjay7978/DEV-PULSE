import { levelOf, levelThresholds, type Level } from "@/lib/contribution-levels";
import { topProgrammingLanguages } from "@/lib/languages";
import type { AnalysisResult } from "@/lib/schemas";
import { formatDay, isoDate, longestStreak, MIN_STREAK_SLIDE, pluralize, weekdayIndex } from "@/lib/wrapped";

/**
 * Code symphony: the contribution calendar as a piece of music. Pure and
 * deterministic: the same report always gives the same song, anchored to the
 * calendar's own last day (never the clock). Every note comes from a real
 * number, and everything sits on a pentatonic scale so any year sounds
 * musical. The browser's Web Audio engine (`components/symphony/synth.ts`)
 * plays the result.
 */

/** 52 weeks: one 16th note per day. */
export const SYMPHONY_DAYS = 364;
export const MIN_BPM = 84;
export const MAX_BPM = 116;
/** A score at or above this plays in a major key. */
export const MAJOR_SCORE = 60;
/** Weeks with this many active days get hi-hats. */
export const HAT_ACTIVE_DAYS = 5;

export const MAJOR_PENTATONIC = [0, 2, 4, 7, 9] as const;
export const MINOR_PENTATONIC = [0, 3, 5, 7, 10] as const;
const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"] as const;

/** A key per language; others get a stable hashed key. */
const LANGUAGE_KEYS: Record<string, number> = {
  TypeScript: 0,
  JavaScript: 7,
  Python: 9,
  Java: 2,
  Go: 4,
  Rust: 5,
  "C++": 11,
  C: 0,
  "C#": 3,
  Ruby: 8,
  PHP: 10,
  Kotlin: 6,
  Swift: 1,
};

/** Bass/pad roots in semitones: I–V–vi–IV in major, i–VI–III–VII in minor. */
const PROGRESSION = { major: [0, 7, 9, 5], minor: [0, 8, 3, 10] } as const;

export type Voice = "lead" | "sparkle" | "bass" | "pad" | "kick" | "hat" | "crash";
export const VOICES: readonly Voice[] = ["lead", "sparkle", "bass", "pad", "kick", "hat", "crash"];
/** The layers a listener can switch, and the voices in each. */
export const LAYERS = {
  melody: ["lead", "sparkle"],
  bass: ["bass"],
  drums: ["kick", "hat", "crash"],
  pad: ["pad"],
} as const satisfies Record<string, readonly Voice[]>;
export type Layer = keyof typeof LAYERS;

export interface Note {
  /** Start, in 16th-note steps from the beginning. */
  step: number;
  /** Length in steps. */
  length: number;
  /** MIDI pitch (drums use 0). */
  pitch: number;
  /** 0–1. */
  velocity: number;
  voice: Voice;
  /** The calendar day (index into `days`) this note comes from, if any. */
  day: number | null;
  /** Pads only: filter brightness 0–1, from the month's total. */
  brightness?: number;
}

export interface Score {
  username: string;
  from: string;
  to: string;
  days: number[];
  levels: Level[];
  /** Weekday (Monday = 0) of the first day, so the grid lines up like GitHub's. */
  offset: number;
  weeks: number;
  bpm: number;
  stepSeconds: number;
  steps: number;
  /** Seconds, including a short tail for the last notes to ring out. */
  duration: number;
  key: { root: number; name: string; language: string | null };
  mode: "major" | "minor";
  notes: Note[];
  stats: {
    total: number;
    activeDays: number;
    streak: { length: number; start: string; end: string } | null;
    bestDay: { date: string; count: number } | null;
    loudWeeks: number;
    hatWeeks: number;
  };
}

export type SymphonyReport = Pick<AnalysisResult, "profile" | "score" | "activity" | "languageShare" | "technologies">;

function hashKey(name: string): number {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash % 12;
}

export function keyFor(language: string | null): number {
  if (!language) return 0;
  return LANGUAGE_KEYS[language] ?? hashKey(language);
}

export function tempoFor(activeDays: number): number {
  return Math.round(MIN_BPM + (MAX_BPM - MIN_BPM) * Math.min(1, activeDays / SYMPHONY_DAYS));
}

/** A scale degree (any integer, wrapping into octaves) as a MIDI pitch. */
export function scalePitch(root: number, scale: readonly number[], degree: number): number {
  const octave = Math.floor(degree / scale.length);
  const index = ((degree % scale.length) + scale.length) % scale.length;
  return root + octave * 12 + scale[index];
}

const median = (values: number[]) => {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

const dayNumber = (date: string) => Math.round(Date.parse(`${date}T00:00:00Z`) / 86_400_000);

export function compose(report: SymphonyReport): Score | null {
  const calendar = report.activity;
  if (!calendar || calendar.days.length === 0) return null;
  const days = calendar.days.slice(-SYMPHONY_DAYS);
  const to = calendar.to;
  const from = isoDate(dayNumber(to) - days.length + 1);
  const offset = weekdayIndex(from);
  const thresholds = levelThresholds(days);
  const levels = days.map((count) => levelOf(count, thresholds));

  const language = topProgrammingLanguages(report, 1)[0] ?? null;
  const root = keyFor(language);
  const mode = report.score >= MAJOR_SCORE ? "major" : "minor";
  const scale = mode === "major" ? MAJOR_PENTATONIC : MINOR_PENTATONIC;
  const progression = PROGRESSION[mode];

  const activeDays = days.filter((count) => count > 0).length;
  const total = days.reduce((sum, count) => sum + count, 0);
  const bpm = tempoFor(activeDays);
  const stepSeconds = 60 / bpm / 4;
  const steps = days.length;

  const notes: Note[] = [];
  const weekOf = (index: number) => Math.floor((index + offset) / 7);
  const weeks = weekOf(days.length - 1) + 1;

  // Melody: one 16th per day; the weekday picks the degree, the level lifts it.
  levels.forEach((level, index) => {
    if (level === 0) return;
    const weekday = (index + offset) % 7;
    const degree = weekday + (level >= 3 ? scale.length : 0);
    notes.push({ step: index, length: 2, pitch: scalePitch(60 + root, scale, degree), velocity: 0.35 + 0.65 * (level / 4), voice: "lead", day: index });
  });

  // Per-week numbers for bass and drums.
  const weekTotals = Array<number>(weeks).fill(0);
  const weekActive = Array<number>(weeks).fill(0);
  const weekStart = Array<number>(weeks).fill(-1);
  days.forEach((count, index) => {
    const week = weekOf(index);
    weekTotals[week] += count;
    if (count > 0) weekActive[week] += 1;
    if (weekStart[week] < 0) weekStart[week] = index;
  });
  const busiestWeek = Math.max(1, ...weekTotals);
  const loudLine = median(weekTotals.filter((value) => value > 0));
  let loudWeeks = 0;
  let hatWeeks = 0;

  for (let week = 0; week < weeks; week++) {
    const start = weekStart[week];
    const end = week + 1 < weeks ? weekStart[week + 1] : steps;
    if (weekTotals[week] > 0) {
      notes.push({
        step: start,
        length: end - start,
        pitch: 36 + root + progression[week % progression.length],
        velocity: 0.45 + 0.55 * (weekTotals[week] / busiestWeek),
        voice: "bass",
        day: null,
      });
    }
    const loud = weekTotals[week] > 0 && weekTotals[week] > loudLine;
    const hats = weekActive[week] >= HAT_ACTIVE_DAYS;
    if (loud) loudWeeks += 1;
    if (hats) hatWeeks += 1;
    for (let step = start; step < end; step++) {
      if (loud && step % 4 === 0) notes.push({ step, length: 1, pitch: 0, velocity: 0.8, voice: "kick", day: null });
      if (hats && step % 4 === 2) notes.push({ step, length: 1, pitch: 0, velocity: 0.35, voice: "hat", day: null });
    }
  }

  // Pads: one chord per calendar month, brighter for a busier month.
  const months: Array<{ start: number; end: number; total: number }> = [];
  days.forEach((count, index) => {
    const month = isoDate(dayNumber(from) + index).slice(0, 7);
    const last = months.at(-1);
    if (last && isoDate(dayNumber(from) + last.start).slice(0, 7) === month) {
      last.end = index + 1;
      last.total += count;
    } else months.push({ start: index, end: index + 1, total: count });
  });
  const busiestMonth = Math.max(1, ...months.map((month) => month.total));
  const triad = mode === "major" ? [0, 4, 7] : [0, 3, 7];
  months.forEach((month, index) => {
    const chordRoot = 48 + root + progression[index % progression.length];
    const brightness = month.total / busiestMonth;
    for (const interval of triad) {
      notes.push({ step: month.start, length: month.end - month.start, pitch: chordRoot + interval, velocity: 0.25 + 0.35 * brightness, voice: "pad", day: null, brightness });
    }
  });

  // Highlights: a sparkle over the longest streak, a crash and an octave jump on the best day.
  const streak = longestStreak(days, from);
  if (streak && streak.length >= MIN_STREAK_SLIDE) {
    const first = dayNumber(streak.start) - dayNumber(from);
    for (let index = first; index < first + streak.length; index++) {
      const weekday = (index + offset) % 7;
      notes.push({ step: index, length: 1, pitch: scalePitch(72 + root, scale, weekday + scale.length), velocity: 0.3, voice: "sparkle", day: index });
    }
  }
  let bestDay: Score["stats"]["bestDay"] = null;
  days.forEach((count, index) => {
    if (count > 0 && (!bestDay || count > bestDay.count)) bestDay = { date: isoDate(dayNumber(from) + index), count };
  });
  if (bestDay) {
    const index = dayNumber((bestDay as { date: string }).date) - dayNumber(from);
    notes.push({ step: index, length: 1, pitch: 0, velocity: 0.9, voice: "crash", day: index });
    const lead = notes.find((note) => note.voice === "lead" && note.day === index);
    if (lead) lead.pitch += 12;
  }

  notes.sort((a, b) => a.step - b.step || VOICES.indexOf(a.voice) - VOICES.indexOf(b.voice) || a.pitch - b.pitch);

  return {
    username: report.profile.username,
    from,
    to,
    days,
    levels,
    offset,
    weeks,
    bpm,
    stepSeconds,
    steps,
    duration: steps * stepSeconds + 2.5,
    key: { root, name: NOTE_NAMES[root], language },
    mode,
    notes,
    stats: { total, activeDays, streak: streak && streak.length >= MIN_STREAK_SLIDE ? streak : null, bestDay, loudWeeks, hatWeeks },
  };
}

/** "How your year became music": each rule with the real number behind it. */
export function explainScore(score: Score): Array<{ label: string; text: string }> {
  const { stats } = score;
  return [
    {
      label: "Melody",
      text: `${pluralize(stats.activeDays, "note")}: one per day you contributed (${pluralize(SYMPHONY_DAYS - stats.activeDays, "quiet day")} are rests). The weekday picks the note; busier days jump an octave.`,
    },
    { label: "Key", text: `${score.key.name} ${score.mode}, ${score.key.language ? `from ${score.key.language}` : "the default, with no top language"}; ${score.mode} because the score is ${score.mode === "major" ? `${MAJOR_SCORE} or more` : `under ${MAJOR_SCORE}`}.` },
    { label: "Tempo", text: `${score.bpm} bpm, from ${pluralize(stats.activeDays, "active day")} (${MIN_BPM}–${MAX_BPM}, faster when more days are active).` },
    { label: "Bass", text: "One note per week, louder for a bigger week; empty weeks are silent." },
    { label: "Drums", text: `A kick in ${pluralize(stats.loudWeeks, "week")} above your median, hi-hats in ${pluralize(stats.hatWeeks, "week")} with ${HAT_ACTIVE_DAYS}+ active days.` },
    { label: "Pads", text: "One chord per month, brighter when the month was busier." },
    {
      label: "Highlights",
      text: [
        stats.streak ? `Sparkles over your ${stats.streak.length}-day streak (${formatDay(stats.streak.start)}–${formatDay(stats.streak.end)})` : null,
        stats.bestDay ? `a cymbal on your best day, ${formatDay(stats.bestDay.date)} (${pluralize(stats.bestDay.count, "contribution")})` : null,
      ]
        .filter(Boolean)
        .join(", and ")
        .replace(/^./, (char) => char.toUpperCase()) || "No streak or standout day yet.",
    },
  ];
}

/** The calendar column (week) a step falls in. */
export const weekAt = (score: Pick<Score, "offset">, step: number) => Math.floor((step + score.offset) / 7);

/** Opens the symphony player mounted on this page. */
export const OPEN_SYMPHONY_EVENT = "devpulse:open-symphony";
export function openSymphony(): void {
  window.dispatchEvent(new Event(OPEN_SYMPHONY_EVENT));
}
