"use client";

import { type Layer, LAYERS, type Note, type Score, type Voice } from "@/lib/symphony";
import { encodeWav } from "@/lib/wav";

/**
 * A tiny Web Audio synth for a `Score`: one voice per layer, an envelope per
 * note, a feedback delay for space and a compressor so nothing clips. The
 * same graph renders offline for the WAV download. No samples, no
 * dependencies.
 */

const LOOKAHEAD = 0.12;
const TICK_MS = 25;
const SAMPLE_RATE = 44_100;

const LAYER_OF = Object.fromEntries(Object.entries(LAYERS).flatMap(([layer, voices]) => voices.map((voice) => [voice, layer]))) as Record<Voice, Layer>;
const freq = (pitch: number) => 440 * 2 ** ((pitch - 69) / 12);

interface Graph {
  context: BaseAudioContext;
  layers: Record<Layer, GainNode>;
  send: GainNode;
  noise: AudioBuffer;
  output: AudioNode;
}

function buildGraph(context: BaseAudioContext, score: Score, destination: AudioNode): Graph {
  const compressor = context.createDynamicsCompressor();
  compressor.threshold.value = -16;
  compressor.knee.value = 12;
  compressor.ratio.value = 4;
  compressor.attack.value = 0.005;
  compressor.release.value = 0.2;
  const master = context.createGain();
  master.gain.value = 0.85;
  master.connect(compressor).connect(destination);

  // A dotted-eighth echo (3 steps), fed by the melody.
  const delay = context.createDelay(2);
  delay.delayTime.value = score.stepSeconds * 3;
  const feedback = context.createGain();
  feedback.gain.value = 0.32;
  const wet = context.createGain();
  wet.gain.value = 0.28;
  const tone = context.createBiquadFilter();
  tone.type = "lowpass";
  tone.frequency.value = 3_200;
  const send = context.createGain();
  send.connect(delay);
  delay.connect(tone).connect(feedback).connect(delay);
  tone.connect(wet).connect(master);

  const layers = {} as Record<Layer, GainNode>;
  for (const layer of Object.keys(LAYERS) as Layer[]) {
    const gain = context.createGain();
    gain.connect(master);
    layers[layer] = gain;
  }

  const noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
  const data = noise.getChannelData(0);
  // A fixed pseudo-random sequence, so the offline render is reproducible too.
  let seed = 7;
  for (let index = 0; index < data.length; index++) {
    seed = (seed * 16807) % 2147483647;
    data[index] = (seed / 2147483647) * 2 - 1;
  }
  return { context, layers, send, noise, output: master };
}

type Source = AudioScheduledSourceNode;

/** Schedules one note at `time`; returns the sources so playback can stop them. */
function playNote(graph: Graph, score: Score, note: Note, time: number): Source[] {
  const { context, layers, send, noise } = graph;
  const out = layers[LAYER_OF[note.voice]];
  const length = Math.max(1, note.length) * score.stepSeconds;
  const env = context.createGain();
  env.gain.value = 0;
  env.connect(out);
  const sources: Source[] = [];
  const osc = (type: OscillatorType, frequency: number, detune = 0) => {
    const node = context.createOscillator();
    node.type = type;
    node.frequency.value = frequency;
    node.detune.value = detune;
    sources.push(node);
    return node;
  };
  const noiseSource = () => {
    const node = context.createBufferSource();
    node.buffer = noise;
    node.loop = true;
    sources.push(node);
    return node;
  };
  const filter = (type: BiquadFilterType, frequency: number) => {
    const node = context.createBiquadFilter();
    node.type = type;
    node.frequency.value = frequency;
    return node;
  };
  let end = time + length;

  switch (note.voice) {
    case "lead": {
      const peak = 0.2 * note.velocity;
      end = time + length + 0.35;
      env.gain.setValueAtTime(0, time);
      env.gain.linearRampToValueAtTime(peak, time + 0.006);
      env.gain.exponentialRampToValueAtTime(0.0001, end);
      osc("triangle", freq(note.pitch)).connect(env);
      osc("sine", freq(note.pitch), 7).connect(env);
      env.connect(send);
      break;
    }
    case "sparkle": {
      end = time + 0.22;
      env.gain.setValueAtTime(0, time);
      env.gain.linearRampToValueAtTime(0.07 * note.velocity * 2, time + 0.004);
      env.gain.exponentialRampToValueAtTime(0.0001, end);
      osc("sine", freq(note.pitch)).connect(env);
      env.connect(send);
      break;
    }
    case "bass": {
      const peak = 0.32 * note.velocity;
      end = time + length + 0.12;
      const low = filter("lowpass", 480);
      low.connect(env);
      env.gain.setValueAtTime(0, time);
      env.gain.linearRampToValueAtTime(peak, time + 0.012);
      env.gain.setTargetAtTime(peak * 0.6, time + 0.05, 0.3);
      env.gain.setTargetAtTime(0, time + length, 0.04);
      osc("sine", freq(note.pitch)).connect(low);
      osc("triangle", freq(note.pitch + 12)).connect(low);
      break;
    }
    case "pad": {
      const peak = 0.045 * note.velocity;
      end = time + length + 0.9;
      const low = filter("lowpass", 450 + 2_600 * (note.brightness ?? 0.5));
      low.Q.value = 0.7;
      low.connect(env);
      env.gain.setValueAtTime(0, time);
      env.gain.linearRampToValueAtTime(peak, time + Math.min(0.5, length / 2));
      env.gain.setValueAtTime(peak, time + length);
      env.gain.linearRampToValueAtTime(0, end);
      osc("sawtooth", freq(note.pitch), -6).connect(low);
      osc("sawtooth", freq(note.pitch), 6).connect(low);
      break;
    }
    case "kick": {
      end = time + 0.3;
      const node = osc("sine", 140);
      node.frequency.setValueAtTime(140, time);
      node.frequency.exponentialRampToValueAtTime(42, time + 0.14);
      env.gain.setValueAtTime(0.85 * note.velocity, time);
      env.gain.exponentialRampToValueAtTime(0.0001, end);
      node.connect(env);
      break;
    }
    case "hat": {
      end = time + 0.06;
      env.gain.setValueAtTime(0.13 * note.velocity * 2, time);
      env.gain.exponentialRampToValueAtTime(0.0001, end);
      noiseSource().connect(filter("highpass", 7_500)).connect(env);
      break;
    }
    case "crash": {
      end = time + 1.6;
      env.gain.setValueAtTime(0.22 * note.velocity, time);
      env.gain.exponentialRampToValueAtTime(0.0001, end);
      noiseSource().connect(filter("highpass", 3_500)).connect(env);
      env.connect(send);
      break;
    }
  }

  for (const source of sources) {
    source.start(time);
    source.stop(end + 0.05);
  }
  return sources;
}

/** Live playback with a look-ahead scheduler, pause/seek and layer switches. */
export class SymphonyEngine {
  private context: AudioContext | null = null;
  private graph: Graph | null = null;
  private analyser: AnalyserNode | null = null;
  private timer = 0;
  private startTime = 0;
  private next = 0;
  private active: Source[] = [];
  private muted = new Set<Layer>();
  playing = false;

  constructor(
    private readonly score: Score,
    private readonly onEnd: () => void,
  ) {}

  /** The analyser for the visualizer, once playback has started. */
  get analyserNode(): AnalyserNode | null {
    return this.analyser;
  }

  /** The current position in steps (fractional). */
  position(): number {
    if (!this.context || !this.playing) return this.pausedAt;
    return (this.context.currentTime - this.startTime) / this.score.stepSeconds;
  }

  private pausedAt = 0;

  private ensureContext(): AudioContext {
    if (!this.context) {
      const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.context = new Context();
      this.analyser = this.context.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.75;
      this.analyser.connect(this.context.destination);
      this.graph = buildGraph(this.context, this.score, this.analyser);
      for (const layer of this.muted) this.graph.layers[layer].gain.value = 0;
    }
    return this.context;
  }

  async play(fromStep = this.pausedAt): Promise<void> {
    const context = this.ensureContext();
    if (context.state === "suspended") await context.resume();
    this.stopSources();
    const step = Math.max(0, Math.min(this.score.steps, fromStep));
    this.startTime = context.currentTime + 0.06 - step * this.score.stepSeconds;
    this.next = this.score.notes.findIndex((note) => note.step >= step);
    if (this.next < 0) this.next = this.score.notes.length;
    this.playing = true;
    window.clearInterval(this.timer);
    this.timer = window.setInterval(() => this.tick(), TICK_MS);
    this.tick();
  }

  pause(): void {
    this.pausedAt = Math.min(this.score.steps, this.position());
    this.playing = false;
    window.clearInterval(this.timer);
    this.stopSources();
  }

  seek(step: number): void {
    this.pausedAt = Math.max(0, Math.min(this.score.steps - 1, step));
    if (this.playing) void this.play(this.pausedAt);
  }

  setLayer(layer: Layer, on: boolean): void {
    if (on) this.muted.delete(layer);
    else this.muted.add(layer);
    const gain = this.graph?.layers[layer].gain;
    if (gain && this.context) gain.setTargetAtTime(on ? 1 : 0, this.context.currentTime, 0.03);
  }

  dispose(): void {
    window.clearInterval(this.timer);
    this.stopSources();
    this.playing = false;
    void this.context?.close().catch(() => {});
    this.context = null;
    this.graph = null;
    this.analyser = null;
  }

  private tick(): void {
    const context = this.context;
    const graph = this.graph;
    if (!context || !graph) return;
    const horizon = context.currentTime + LOOKAHEAD;
    const { notes, stepSeconds, steps } = this.score;
    while (this.next < notes.length && this.startTime + notes[this.next].step * stepSeconds < horizon) {
      const note = notes[this.next];
      this.active.push(...playNote(graph, this.score, note, this.startTime + note.step * stepSeconds));
      this.next += 1;
    }
    // Forget sources that have finished.
    if (this.active.length > 400) this.active = this.active.slice(-200);
    if (this.position() >= steps + 8) {
      this.playing = false;
      this.pausedAt = 0;
      window.clearInterval(this.timer);
      this.onEnd();
    }
  }

  private stopSources(): void {
    const now = this.context?.currentTime ?? 0;
    for (const source of this.active) {
      try {
        source.stop(now + 0.02);
      } catch {
        // Already stopped.
      }
    }
    this.active = [];
  }
}

/** Renders the whole score (only the layers that are on) to a WAV file. */
export async function renderWav(score: Score, layers: Record<Layer, boolean>): Promise<Blob> {
  const context = new OfflineAudioContext(2, Math.ceil(score.duration * SAMPLE_RATE), SAMPLE_RATE);
  const graph = buildGraph(context, score, context.destination);
  for (const layer of Object.keys(layers) as Layer[]) graph.layers[layer].gain.value = layers[layer] ? 1 : 0;
  for (const note of score.notes) playNote(graph, score, note, 0.05 + note.step * score.stepSeconds);
  const rendered = await context.startRendering();
  const channels = Array.from({ length: rendered.numberOfChannels }, (_, index) => rendered.getChannelData(index));
  return new Blob([encodeWav(channels, rendered.sampleRate)], { type: "audio/wav" });
}
