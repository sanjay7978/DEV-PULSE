import { describe, expect, it } from "vitest";
import demoReport from "@/lib/__tests__/fixtures/sample-report.json";
import { analysisResultSchema, type AnalysisResult } from "@/lib/schemas";
import { compose, explainScore, keyFor, MAJOR_PENTATONIC, MAX_BPM, MIN_BPM, MINOR_PENTATONIC, SYMPHONY_DAYS, tempoFor } from "@/lib/symphony";
import { encodeWav } from "@/lib/wav";

const demo = analysisResultSchema.parse(demoReport);

function withDays(days: number[], overrides: Partial<AnalysisResult> = {}): AnalysisResult {
  return { ...structuredClone(demo), activity: { from: "2025-01-06", to: "2026-01-04", days }, ...overrides };
}

const inScale = (pitch: number, root: number, scale: readonly number[]) => scale.includes((((pitch - root) % 12) + 12) % 12);

describe("compose", () => {
  const score = compose(demo)!;

  it("is deterministic", () => {
    expect(compose(demo)).toEqual(score);
  });

  it("plays one melody note per active day and rests on every quiet day", () => {
    const leads = score.notes.filter((note) => note.voice === "lead");
    expect(leads).toHaveLength(score.days.filter((count) => count > 0).length);
    for (const note of leads) expect(score.days[note.day!]).toBeGreaterThan(0);
    expect(new Set(leads.map((note) => note.day)).size).toBe(leads.length);
    expect(score.days.length).toBeLessThanOrEqual(SYMPHONY_DAYS);
  });

  it("keeps every pitched melody and sparkle note on the pentatonic scale", () => {
    const scale = score.mode === "major" ? MAJOR_PENTATONIC : MINOR_PENTATONIC;
    for (const note of score.notes.filter((item) => item.voice === "lead" || item.voice === "sparkle")) {
      expect(inScale(note.pitch, score.key.root, scale)).toBe(true);
    }
  });

  it("moves forward in time and fits the length", () => {
    for (let index = 1; index < score.notes.length; index++) expect(score.notes[index].step).toBeGreaterThanOrEqual(score.notes[index - 1].step);
    for (const note of score.notes) expect(note.step + note.length).toBeLessThanOrEqual(score.steps + 2);
    expect(score.duration).toBeCloseTo(score.steps * score.stepSeconds + 2.5);
    expect(score.stepSeconds).toBeCloseTo(60 / score.bpm / 4);
  });

  it("takes the key from the top language and the mode from the score", () => {
    expect(keyFor("TypeScript")).toBe(0);
    expect(keyFor("Python")).toBe(9);
    expect(keyFor("Zig")).toBe(keyFor("Zig"));
    expect(keyFor(null)).toBe(0);
    expect(compose({ ...demo, score: 59 })!.mode).toBe("minor");
    expect(compose({ ...demo, score: 60 })!.mode).toBe("major");
  });

  it("keeps the tempo in bounds", () => {
    expect(tempoFor(0)).toBe(MIN_BPM);
    expect(tempoFor(SYMPHONY_DAYS)).toBe(MAX_BPM);
    expect(tempoFor(10_000)).toBe(MAX_BPM);
  });

  it("puts sparkles over the longest streak and a crash on the best day", () => {
    const days = Array<number>(SYMPHONY_DAYS).fill(0);
    for (let index = 100; index < 110; index++) days[index] = 2;
    days[200] = 40;
    const song = compose(withDays(days))!;
    const sparkles = song.notes.filter((note) => note.voice === "sparkle").map((note) => note.day);
    expect(sparkles).toEqual(Array.from({ length: 10 }, (_, index) => 100 + index));
    expect(song.notes.filter((note) => note.voice === "crash").map((note) => note.day)).toEqual([200]);
    expect(song.stats.streak?.length).toBe(10);
  });

  it("goes silent for empty weeks", () => {
    const days = Array<number>(SYMPHONY_DAYS).fill(0);
    days[3] = 1;
    const song = compose(withDays(days))!;
    expect(song.notes.filter((note) => note.voice === "bass")).toHaveLength(1);
    expect(song.notes.filter((note) => note.voice === "hat")).toHaveLength(0);
  });

  it("returns null without a calendar", () => {
    expect(compose({ ...demo, activity: null })).toBeNull();
    expect(compose(withDays([]))).toBeNull();
  });

  it("can't be pushed around by one huge day: tempo, key and mode stay put", () => {
    const days = [...score.days];
    const index = days.findIndex((count) => count > 0);
    days[index] += 5_000;
    const padded = compose({ ...demo, activity: { ...demo.activity!, days } })!;
    expect(padded.bpm).toBe(score.bpm);
    expect(padded.mode).toBe(score.mode);
    expect(padded.key).toEqual(score.key);
    expect(padded.notes.filter((note) => note.voice === "lead")).toHaveLength(score.notes.filter((note) => note.voice === "lead").length);
  });

  it("explains itself with the real numbers", () => {
    const text = explainScore(score)
      .map((line) => line.text)
      .join(" ");
    expect(text).toContain(`${score.bpm} bpm`);
    expect(text).toContain(`${score.stats.activeDays.toLocaleString("en-US")} active day`);
    if (score.key.language) expect(text).toContain(score.key.language);
  });
});

describe("encodeWav", () => {
  it("writes a valid 16-bit PCM header and every sample", () => {
    const left = new Float32Array([0, 0.5, -0.5, 1]);
    const right = new Float32Array([0, -1, 1, 0.25]);
    const buffer = encodeWav([left, right], 44_100);
    const view = new DataView(buffer);
    const text = (offset: number, length: number) => String.fromCharCode(...new Uint8Array(buffer, offset, length));
    expect(text(0, 4)).toBe("RIFF");
    expect(text(8, 4)).toBe("WAVE");
    expect(view.getUint16(22, true)).toBe(2);
    expect(view.getUint32(24, true)).toBe(44_100);
    expect(view.getUint16(34, true)).toBe(16);
    expect(view.getUint32(40, true)).toBe(4 * 2 * 2);
    expect(buffer.byteLength).toBe(44 + 16);
    expect(view.getInt16(44 + (1 * 2 + 1) * 2, true)).toBe(-0x8000); // right channel, frame 1
    expect(view.getInt16(44 + 3 * 2 * 2, true)).toBe(0x7fff); // left channel, frame 3
  });
});
