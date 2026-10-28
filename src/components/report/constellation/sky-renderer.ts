import { type Constellation, project, type Rotation, type Star, visibleAt } from "@/lib/constellation";

/**
 * Draws a Code Constellation on a canvas as a living 3D sky: nebulas behind
 * each language, glowing stars with diffraction spikes and orbiting
 * technology moons, constellation lines carrying pulses of light, parallax
 * background stars, shooting stars, and a warp-in intro.
 *
 * Plain Canvas 2D, no React and no libraries. The layout itself comes from
 * the pure, deterministic `buildConstellation`; only decoration (twinkle,
 * shooting stars) uses time or chance.
 */

export interface StarPosition {
  x: number;
  y: number;
  /** Drawn radius in CSS pixels. */
  r: number;
  visible: boolean;
}

export interface SkyHighlight {
  stars: Set<string>;
  links: Set<string>;
  /** Drawn on the sky next to the lit constellation, e.g. "React constellation · 6 stars". */
  label?: string;
}

export interface SkyOptions {
  constellation: Constellation;
  reducedMotion: boolean;
  /** "top" names the biggest stars; "all" names every star (fullscreen). */
  labels: "none" | "top" | "all";
  /** How strongly the pointer tilts the sky (0 = not at all). */
  parallax?: number;
  /** Called after every frame with each star's position in CSS pixels, to move the accessible buttons. */
  onFrame?: (positions: Map<string, StarPosition>) => void;
}

interface Palette {
  stars: string[];
  other: string;
  night: string;
  foreground: string;
  muted: string;
  font: string;
}

interface BackgroundStar {
  x: number;
  y: number;
  size: number;
  layer: number;
  phase: number;
}

interface ShootingStar {
  x: number;
  y: number;
  vx: number;
  vy: number;
  born: number;
}

const INTRO_MS = 2600;
const linkId = (from: string, to: string) => `${from}\u0000${to}`;
const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const easeOut = (value: number) => 1 - (1 - clamp01(value)) ** 3;
const easeBack = (value: number) => {
  const t = clamp01(value);
  return 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;
};

/** Normalizes any CSS color to "#rrggbb" through the canvas parser. */
function toHex(context: CanvasRenderingContext2D, color: string, fallback: string): string {
  context.fillStyle = fallback;
  context.fillStyle = color.trim() || fallback;
  return String(context.fillStyle);
}

function rgba(hex: string, alpha: number): string {
  const value = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${clamp01(alpha)})`;
}

/** A soft round glow, drawn once per color and reused as an image. */
function glowSprite(color: string, core: boolean): HTMLCanvasElement {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d")!;
  const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  if (core) {
    gradient.addColorStop(0, "rgba(255,255,255,1)");
    gradient.addColorStop(0.28, rgba(color, 1));
    gradient.addColorStop(0.62, rgba(color, 0.9));
    gradient.addColorStop(1, rgba(color, 0));
  } else {
    gradient.addColorStop(0, rgba(color, 0.55));
    gradient.addColorStop(0.35, rgba(color, 0.18));
    gradient.addColorStop(1, rgba(color, 0));
  }
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  return canvas;
}

/** A small seeded generator for the background, so the sky looks the same on every visit. */
function seeded(seed: number) {
  let state = seed || 1;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export class SkyRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
  private options: SkyOptions;
  private palette!: Palette;
  private sprites = new Map<string, { glow: HTMLCanvasElement; core: HTMLCanvasElement }>();
  private background: BackgroundStar[] = [];
  private shooting: ShootingStar[] = [];
  private nextShooting = 0;
  private width = 0;
  private height = 0;
  private ratio = 1;
  private frame = 0;
  private running = false;
  private dirty = true;
  private clock = 0;
  private lastTick = 0;
  private introStart: number | null = null;
  private pointer = { x: 0, y: 0 };
  private drag = 0;
  private rotation: Rotation = { yaw: 0, pitch: 0 };
  private active: string | null = null;
  private highlight: SkyHighlight | null = null;
  private time: number | null = null;
  private positions = new Map<string, StarPosition>();
  private labelled = new Set<string>();
  private labels: Array<{ name: string; x: number; y: number; active: boolean; alpha: number }> = [];

  constructor(canvas: HTMLCanvasElement, options: SkyOptions) {
    this.canvas = canvas;
    this.context = canvas.getContext("2d")!;
    this.options = options;
    this.readPalette();
    this.labelled = this.chooseLabels();
  }

  // ---- public controls -------------------------------------------------------

  /** Re-reads the theme tokens (call after a theme change). */
  readPalette() {
    const style = getComputedStyle(this.canvas);
    const read = (name: string, fallback: string) => toHex(this.context, style.getPropertyValue(name), fallback);
    this.palette = {
      stars: ["#79dca6", "#7fb4ff", "#f0c060", "#ff9b85", "#c9a2ff"].map((fallback, index) => read(`--star-${index + 1}`, fallback)),
      other: read("--star-other", "#aab0b8"),
      night: read("--night", "#0b0e12"),
      foreground: read("--night-foreground", "#ebeae6"),
      muted: read("--night-muted", "#a3a7ae"),
      font: getComputedStyle(document.body).getPropertyValue("--font-geist-mono").trim() || "ui-monospace, monospace",
    };
    this.sprites.clear();
    this.dirty = true;
  }

  resize(width: number, height: number) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.ratio = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(this.width * this.ratio);
    this.canvas.height = Math.round(this.height * this.ratio);
    // Background star count follows the area, fewer on phones.
    const count = Math.round(Math.min(320, Math.max(90, (this.width * this.height) / 2600)));
    const next = seeded(this.options.constellation.stars.length * 7919 + 17);
    this.background = Array.from({ length: count }, () => ({ x: next(), y: next(), size: 0.35 + next() ** 3 * 1.6, layer: Math.floor(next() * 3), phase: next() * Math.PI * 2 }));
    this.labelled = this.chooseLabels();
    this.dirty = true;
    if (!this.running) this.draw();
  }

  setLabels(labels: SkyOptions["labels"]) {
    this.options = { ...this.options, labels };
    this.labelled = this.chooseLabels();
    this.dirty = true;
  }

  /** Pointer position over the sky, -1…1 on both axes. */
  setPointer(x: number, y: number) {
    this.pointer = { x, y };
    this.dirty = true;
  }

  /** Adds a horizontal drag, in CSS pixels. */
  dragBy(dx: number) {
    this.drag += dx * 0.006;
    this.dirty = true;
    if (!this.running) this.draw();
  }

  setActive(name: string | null) {
    this.active = name;
    this.dirty = true;
    if (!this.running) this.draw();
  }

  setHighlight(highlight: SkyHighlight | null) {
    this.highlight = highlight;
    this.dirty = true;
    if (!this.running) this.draw();
  }

  /** Time machine: only repos created by `time` (ms) exist; null shows everything. */
  setTime(time: number | null) {
    this.time = time;
    this.dirty = true;
    if (!this.running) this.draw();
  }

  /** The sky's current turn, for the HUD readout ("012°"). */
  azimuth(): string {
    const degrees = Math.round((((this.rotation.yaw * 180) / Math.PI) % 360 + 360) % 360);
    return `${String(degrees).padStart(3, "0")}°`;
  }

  playIntro() {
    if (this.options.reducedMotion) return;
    this.introStart = performance.now();
    this.dirty = true;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.lastTick = performance.now();
    const tick = (now: number) => {
      if (!this.running) return;
      const elapsed = Math.min(64, now - this.lastTick);
      this.lastTick = now;
      // The sky slows down while a star is being looked at.
      if (!this.options.reducedMotion) this.clock += elapsed * (this.active ? 0.25 : 1);
      if (!this.options.reducedMotion || this.dirty) this.draw(now);
      this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.frame);
  }

  destroy() {
    this.stop();
    this.sprites.clear();
  }

  /** The current sky as a PNG, stamped with a title, for "Save as wallpaper". */
  async toPNG(title: string, subtitle: string): Promise<Blob | null> {
    this.draw(performance.now(), { finished: true });
    const out = document.createElement("canvas");
    out.width = this.canvas.width;
    out.height = this.canvas.height;
    const context = out.getContext("2d")!;
    context.drawImage(this.canvas, 0, 0);
    const scale = this.ratio;
    context.fillStyle = rgba(this.palette.foreground, 0.92);
    context.font = `600 ${22 * scale}px ${getComputedStyle(document.body).fontFamily}`;
    context.fillText(title, 24 * scale, out.height - 46 * scale);
    context.fillStyle = rgba(this.palette.muted, 0.9);
    context.font = `${12 * scale}px ${this.palette.font}`;
    context.fillText(subtitle.toUpperCase(), 24 * scale, out.height - 24 * scale);
    return new Promise((resolve) => out.toBlob(resolve, "image/png"));
  }

  // ---- drawing ---------------------------------------------------------------

  private chooseLabels(): Set<string> {
    const { stars } = this.options.constellation;
    if (this.options.labels === "none") return new Set();
    const ranked = [...stars].sort((a, b) => (b.commits ?? 0) - (a.commits ?? 0) || a.name.localeCompare(b.name));
    if (this.options.labels === "all") return new Set(ranked.map((star) => star.name));
    return new Set(ranked.slice(0, this.width < 640 ? 3 : 6).map((star) => star.name));
  }

  private spritesFor(color: string) {
    let sprite = this.sprites.get(color);
    if (!sprite) {
      sprite = { glow: glowSprite(color, false), core: glowSprite(color, true) };
      this.sprites.set(color, sprite);
    }
    return sprite;
  }

  private colorOf(index: number | null) {
    return index === null ? this.palette.other : this.palette.stars[index];
  }

  /** Fits the sky's own units into the canvas, centered, leaving room for the HUD. */
  private fit() {
    const { width, height } = this.options.constellation;
    const scale = Math.min((this.width * 0.92) / width, (this.height * 0.84) / height);
    return { scale, x: (this.width - width * scale) / 2, y: (this.height - height * scale) / 2 + this.height * 0.015 };
  }

  private draw(now = performance.now(), { finished = false }: { finished?: boolean } = {}) {
    this.dirty = false;
    const context = this.context;
    const { constellation } = this.options;
    const reduced = this.options.reducedMotion;
    const t = this.clock;
    const introElapsed = finished || this.introStart === null ? Number.POSITIVE_INFINITY : now - this.introStart;
    const intro = (from: number, to: number) => (introElapsed === Number.POSITIVE_INFINITY ? 1 : clamp01((introElapsed - from) / (to - from)));
    if (introElapsed > INTRO_MS + 400) this.introStart = null;

    // Rotation: a gentle sway, the pointer's tilt, and any drag, eased toward the target.
    const parallax = this.options.parallax ?? 1;
    const target: Rotation = {
      yaw: (reduced ? 0.12 : Math.sin(t * 0.00011) * 0.2) + this.pointer.x * 0.32 * parallax + this.drag,
      pitch: (reduced ? -0.06 : Math.sin(t * 0.00008) * 0.07) - this.pointer.y * 0.16 * parallax,
    };
    const ease = reduced ? 1 : 0.06;
    this.rotation = { yaw: this.rotation.yaw + (target.yaw - this.rotation.yaw) * ease, pitch: this.rotation.pitch + (target.pitch - this.rotation.pitch) * ease };
    if (Math.abs(target.yaw - this.rotation.yaw) > 0.0005 || Math.abs(target.pitch - this.rotation.pitch) > 0.0005) this.dirty = true;

    context.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    context.globalCompositeOperation = "source-over";
    context.globalAlpha = 1;

    // Deep space: the night color with a faint lighter center.
    context.fillStyle = this.palette.night;
    context.fillRect(0, 0, this.width, this.height);
    const vignette = context.createRadialGradient(this.width * 0.5, this.height * 0.45, 0, this.width * 0.5, this.height * 0.45, Math.max(this.width, this.height) * 0.7);
    vignette.addColorStop(0, rgba(this.palette.foreground, 0.05));
    vignette.addColorStop(1, rgba(this.palette.night, 0));
    context.fillStyle = vignette;
    context.fillRect(0, 0, this.width, this.height);

    context.globalCompositeOperation = "lighter";
    this.drawBackground(t, intro(0, 1100), reduced);

    const fit = this.fit();
    const toScreen = (point: { x: number; y: number; z: number }) => {
      const projected = project(point, this.rotation, constellation);
      return { x: fit.x + projected.x * fit.scale, y: fit.y + projected.y * fit.scale, scale: projected.scale };
    };

    // Nebulas: layered soft clouds, a few offset puffs each so they look organic.
    const nebulaAlpha = intro(300, 1400);
    // In the time machine a language's cloud grows with how many of its repos exist yet.
    const languageLife = (language: string) => {
      if (this.time === null) return 1;
      const members = constellation.stars.filter((star) => (star.language ?? "Other") === language);
      const born = members.filter((star) => visibleAt(star, this.time!)).length;
      return born === 0 ? 0 : 0.35 + 0.65 * (born / members.length);
    };
    constellation.nebulae.forEach((nebula, index) => {
      const life = languageLife(nebula.language);
      if (life === 0) return;
      const sprite = this.spritesFor(this.colorOf(nebula.color)).glow;
      const center = toScreen({ x: nebula.x, y: nebula.y, z: -0.6 });
      const puffs = seeded(index * 131 + 7);
      for (let puff = 0; puff < 4; puff += 1) {
        const dx = (puffs() - 0.5) * nebula.rx * 0.8 * fit.scale;
        const dy = (puffs() - 0.5) * nebula.ry * 0.8 * fit.scale;
        const w = nebula.rx * fit.scale * (1.6 + puffs() * 1.4) * center.scale;
        const h = nebula.ry * fit.scale * (1.6 + puffs() * 1.4) * center.scale;
        const drift = reduced ? 0 : Math.sin(t * 0.0002 + puff + index) * 6;
        context.globalAlpha = 0.5 * nebulaAlpha * life;
        context.drawImage(sprite, center.x + dx - w / 2 + drift, center.y + dy - h / 2, w, h);
      }
    });
    context.globalAlpha = 1;

    // Stars that exist at the time machine's moment, with an ignition for newborns.
    const timeline = constellation.timeline;
    const span = timeline ? Math.max(1, Date.parse(timeline.end) - Date.parse(timeline.start)) : 1;
    const birth = (star: Star) => {
      if (this.time === null) return 1;
      if (!visibleAt(star, this.time)) return 0;
      // A star that exists is never fully invisible, even at the moment it's born.
      return Math.max(0.05, clamp01((this.time - Date.parse(star.createdAt)) / (span * 0.05)));
    };
    const ignite = (star: Star) => {
      const count = Math.max(1, constellation.stars.length);
      const start = 700 + (star.order / count) * 1200;
      return intro(start, start + 450);
    };

    const screen = new Map<string, { x: number; y: number; r: number; scale: number; life: number; ignition: number }>();
    for (const star of constellation.stars) {
      const position = toScreen(star);
      screen.set(star.name, { ...position, r: star.r * fit.scale * position.scale, life: birth(star), ignition: ignite(star) });
    }

    // Constellation lines, each carrying a pulse of light.
    const linkProgress = intro(1500, 2400);
    constellation.links.forEach((link, index) => {
      const a = screen.get(link.from)!;
      const b = screen.get(link.to)!;
      if (a.life === 0 || b.life === 0) return;
      const id = linkId(link.from, link.to);
      const lit = this.highlight?.links.has(id) ?? (this.active !== null && (link.from === this.active || link.to === this.active));
      const dimmed = (this.highlight !== null || this.active !== null) && !lit;
      const alpha = (lit ? 0.75 : dimmed ? 0.05 : 0.2) * Math.min(a.life, b.life);
      const end = { x: a.x + (b.x - a.x) * linkProgress, y: a.y + (b.y - a.y) * linkProgress };
      const gradient = context.createLinearGradient(a.x, a.y, end.x, end.y);
      gradient.addColorStop(0, rgba(this.palette.foreground, alpha));
      gradient.addColorStop(1, rgba(this.palette.foreground, alpha * 0.55));
      context.strokeStyle = gradient;
      context.lineWidth = lit ? 1.6 : 0.9;
      context.beginPath();
      context.moveTo(a.x, a.y);
      context.lineTo(end.x, end.y);
      context.stroke();

      if (!reduced && linkProgress === 1 && !dimmed) {
        const travel = (t * (lit ? 0.0005 : 0.00022) + index * 0.37) % 1;
        const px = a.x + (b.x - a.x) * travel;
        const py = a.y + (b.y - a.y) * travel;
        const size = lit ? 18 : 10;
        context.globalAlpha = lit ? 0.95 : 0.45;
        context.drawImage(this.spritesFor(this.palette.foreground).glow, px - size / 2, py - size / 2, size, size);
        context.globalAlpha = 1;
      }
    });

    // Stars, far ones first so near ones draw on top.
    const order = [...constellation.stars].sort((a, b) => screen.get(a.name)!.scale - screen.get(b.name)!.scale);
    this.positions = new Map();
    this.labels = [];
    for (const star of order) {
      const s = screen.get(star.name)!;
      const visible = s.life > 0;
      this.positions.set(star.name, { x: s.x, y: s.y, r: Math.max(s.r, 6), visible });
      if (!visible || s.ignition === 0) continue;
      this.drawStar(star, s, t, reduced, fit.scale);
    }

    this.drawLabels(screen);

    // The lit constellation's name, written on the sky like a star chart.
    if (this.highlight?.label && this.highlight.stars.size > 0) {
      const points = [...this.highlight.stars].map((name) => screen.get(name)).filter((point): point is NonNullable<typeof point> => Boolean(point && point.life > 0));
      if (points.length > 0) {
        const left = Math.min(...points.map((point) => point.x - point.r));
        const top = Math.min(...points.map((point) => point.y - point.r));
        context.globalCompositeOperation = "source-over";
        context.font = `500 11px ${this.palette.font}`;
        context.fillStyle = rgba(this.palette.foreground, 0.85);
        const x = Math.max(12, left - 6);
        const y = Math.max(26, top - 18);
        context.fillText(this.highlight.label.toUpperCase(), x, y);
        context.strokeStyle = rgba(this.palette.foreground, 0.35);
        context.lineWidth = 1;
        context.beginPath();
        context.moveTo(x, y + 6);
        context.lineTo(x + context.measureText(this.highlight.label.toUpperCase()).width, y + 6);
        context.stroke();
        context.globalCompositeOperation = "lighter";
      }
    }

    if (!reduced) this.drawShootingStars(now);

    context.globalCompositeOperation = "source-over";
    context.globalAlpha = 1;
    this.options.onFrame?.(this.positions);
  }

  private drawBackground(t: number, warp: number, reduced: boolean) {
    const context = this.context;
    const cx = this.width / 2;
    const cy = this.height / 2;
    const depth = [0.15, 0.45, 0.9];
    for (const star of this.background) {
      const shift = depth[star.layer];
      let x = (((star.x * this.width - this.rotation.yaw * 260 * shift) % this.width) + this.width) % this.width;
      let y = (((star.y * this.height + this.rotation.pitch * 260 * shift) % this.height) + this.height) % this.height;
      const twinkle = reduced ? 0.8 : 0.55 + 0.45 * Math.sin(t * 0.0018 * (0.5 + shift) + star.phase);
      const alpha = (0.25 + shift * 0.55) * twinkle;
      if (warp < 1) {
        // Warp: stars rush out from the center, trailing streaks.
        const progress = easeOut(warp);
        const fromX = cx + (x - cx) * progress * 0.2;
        const fromY = cy + (y - cy) * progress * 0.2;
        x = cx + (x - cx) * progress;
        y = cy + (y - cy) * progress;
        context.strokeStyle = rgba(this.palette.foreground, alpha * (1 - progress * 0.5));
        context.lineWidth = star.size;
        context.beginPath();
        context.moveTo(fromX + (x - fromX) * progress, fromY + (y - fromY) * progress);
        context.lineTo(x, y);
        context.stroke();
        continue;
      }
      context.fillStyle = rgba(this.palette.foreground, alpha);
      context.fillRect(x, y, star.size, star.size);
    }
  }

  private drawStar(star: Star, s: { x: number; y: number; r: number; scale: number; ignition: number; life: number }, t: number, reduced: boolean, fitScale: number) {
    const context = this.context;
    const color = this.colorOf(star.color);
    const sprite = this.spritesFor(color);
    const isActive = this.active === star.name;
    const inHighlight = this.highlight ? this.highlight.stars.has(star.name) : this.active ? isActive || this.isNeighbor(star.name) : true;
    const focus = inHighlight ? 1 : 0.28;
    const appear = Math.min(easeBack(s.ignition), s.life === 1 ? 1 : easeBack(s.life));
    const r = s.r * appear * (isActive ? 1.25 : 1);
    // Nearer stars are brighter.
    const depthLight = 0.6 + 0.4 * clamp01((s.scale - 0.78) / 0.44);
    const pulse = reduced || star.glow < 0.9 ? 1 : 0.85 + 0.15 * Math.sin(t * 0.003 + star.order);
    const glow = (star.counted ? star.glow : star.glow * 0.35) * depthLight * focus * pulse;

    // Ignition flash: a ring that expands as the star is born.
    const flash = Math.max(s.ignition < 1 ? s.ignition : 0, s.life < 1 ? s.life : 0);
    if (flash > 0 && flash < 1) {
      context.strokeStyle = rgba(color, (1 - flash) * 0.8);
      context.lineWidth = 1.5;
      context.beginPath();
      context.arc(s.x, s.y, s.r * (1 + flash * 4), 0, Math.PI * 2);
      context.stroke();
    }

    // Spotlight and targeting reticle for the star being looked at.
    if (isActive) {
      context.globalAlpha = 0.35;
      const size = r * 14;
      context.drawImage(sprite.glow, s.x - size / 2, s.y - size / 2, size, size);
      context.globalAlpha = 1;
      context.strokeStyle = rgba(this.palette.foreground, 0.7);
      context.lineWidth = 1;
      context.setLineDash([4, 5]);
      context.lineDashOffset = -t * 0.02;
      context.beginPath();
      context.arc(s.x, s.y, r + 14, 0, Math.PI * 2);
      context.stroke();
      context.setLineDash([]);
      for (let tick = 0; tick < 4; tick += 1) {
        const angle = (tick * Math.PI) / 2 + t * 0.0004;
        context.beginPath();
        context.moveTo(s.x + Math.cos(angle) * (r + 18), s.y + Math.sin(angle) * (r + 18));
        context.lineTo(s.x + Math.cos(angle) * (r + 26), s.y + Math.sin(angle) * (r + 26));
        context.stroke();
      }
    }

    // Bloom.
    context.globalAlpha = clamp01(glow * 0.9);
    const bloom = r * 7;
    context.drawImage(sprite.glow, s.x - bloom / 2, s.y - bloom / 2, bloom, bloom);

    // Diffraction spikes on the biggest repos.
    if (star.flare && star.counted) {
      const length = r * (5 + (reduced ? 0 : Math.sin(t * 0.002 + star.order) * 0.6));
      for (const [dx, dy] of [
        [1, 0],
        [0, 1],
      ]) {
        const gradient = context.createLinearGradient(s.x - dx * length, s.y - dy * length, s.x + dx * length, s.y + dy * length);
        gradient.addColorStop(0, rgba(color, 0));
        gradient.addColorStop(0.5, rgba("#ffffff", 0.75 * focus));
        gradient.addColorStop(1, rgba(color, 0));
        context.globalAlpha = 1;
        context.strokeStyle = gradient;
        context.lineWidth = 1.2;
        context.beginPath();
        context.moveTo(s.x - dx * length, s.y - dy * length);
        context.lineTo(s.x + dx * length, s.y + dy * length);
        context.stroke();
      }
    }

    // Core: a hot white center for counted repos, a dashed ghost for discounted ones.
    if (star.counted) {
      context.globalAlpha = clamp01((0.45 + 0.55 * star.glow) * focus * depthLight + 0.15);
      const core = r * 2.9;
      context.drawImage(sprite.core, s.x - core / 2, s.y - core / 2, core, core);
    } else {
      context.globalAlpha = 0.65 * focus;
      context.strokeStyle = color;
      context.lineWidth = 1.2;
      context.setLineDash([3, 3]);
      context.beginPath();
      context.arc(s.x, s.y, Math.max(2, r * 0.85), 0, Math.PI * 2);
      context.stroke();
      context.setLineDash([]);
    }

    // Tests: a ring around the star.
    if (star.tests) {
      context.globalAlpha = 0.7 * focus;
      context.strokeStyle = color;
      context.lineWidth = 1;
      context.beginPath();
      context.arc(s.x, s.y, r + 4, 0, Math.PI * 2);
      context.stroke();
    }

    // Technology moons on a tilted orbit; CI is the brightest moon.
    const moons = star.ci ? [...star.moons, { name: "CI", orbit: (star.moons.at(-1)?.orbit ?? 4) + 5, speed: 0.6, phase: 1 }] : star.moons;
    for (const moon of moons) {
      const angle = moon.phase + (reduced ? 0 : (t / 1000) * moon.speed);
      const orbit = r + moon.orbit * fitScale * s.scale;
      const mx = s.x + Math.cos(angle) * orbit;
      const my = s.y + Math.sin(angle) * orbit * 0.42;
      const isCi = moon.name === "CI";
      context.globalAlpha = (isCi ? 1 : 0.75) * focus * (s.ignition === 1 ? 1 : s.ignition);
      context.fillStyle = isCi ? "#ffffff" : rgba(this.palette.foreground, 0.85);
      context.beginPath();
      context.arc(mx, my, isCi ? 2.1 : 1.3, 0, Math.PI * 2);
      context.fill();
    }

    // Names are drawn after every star, so they can avoid each other.
    if (this.labelled.has(star.name) || isActive) {
      this.labels.push({ name: star.name.length > 24 ? `${star.name.slice(0, 23)}…` : star.name, x: s.x, y: s.y + r + (star.tests ? 20 : 16), active: isActive, alpha: Math.max(focus, 0.5) * clamp01(s.ignition) });
    }
    context.globalAlpha = 1;
  }

  /** Star names, the active one first, skipping any that would overlap a name or a star already drawn. */
  private drawLabels(screen: Map<string, { x: number; y: number; r: number; life: number }>) {
    const context = this.context;
    context.globalCompositeOperation = "source-over";
    context.textAlign = "center";
    const boxes: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
    const stars = [...screen.values()].filter((star) => star.life > 0);
    for (const label of [...this.labels].sort((a, b) => Number(b.active) - Number(a.active))) {
      context.font = `${label.active ? 600 : 400} 11px ${this.palette.font}`;
      const half = context.measureText(label.name).width / 2 + 4;
      const box = { x1: label.x - half, y1: label.y - 11, x2: label.x + half, y2: label.y + 4 };
      const hitsName = boxes.some((other) => box.x1 < other.x2 && box.x2 > other.x1 && box.y1 < other.y2 && box.y2 > other.y1);
      const hitsStar = stars.some((star) => star.x + star.r * 0.8 > box.x1 && star.x - star.r * 0.8 < box.x2 && star.y + star.r * 0.8 > box.y1 && star.y - star.r * 0.8 < box.y2);
      if (!label.active && (hitsName || hitsStar)) continue;
      boxes.push(box);
      context.globalAlpha = (label.active ? 1 : 0.8) * label.alpha;
      context.fillStyle = label.active ? this.palette.foreground : this.palette.muted;
      context.fillText(label.name, label.x, label.y);
    }
    context.textAlign = "start";
    context.globalAlpha = 1;
    context.globalCompositeOperation = "lighter";
  }

  private isNeighbor(name: string): boolean {
    if (!this.active) return false;
    return this.options.constellation.links.some((link) => (link.from === this.active && link.to === name) || (link.to === this.active && link.from === name));
  }

  private drawShootingStars(now: number) {
    const context = this.context;
    if (this.nextShooting === 0) this.nextShooting = now + 2500 + Math.random() * 3000;
    if (now > this.nextShooting && this.introStart === null) {
      const fromLeft = Math.random() < 0.5;
      const speed = 0.9 + Math.random() * 0.5;
      this.shooting.push({ x: fromLeft ? Math.random() * this.width * 0.5 : this.width * (0.5 + Math.random() * 0.5), y: Math.random() * this.height * 0.3, vx: (fromLeft ? 1 : -1) * speed, vy: speed * 0.45, born: now });
      this.nextShooting = now + 6000 + Math.random() * 4000;
    }
    this.shooting = this.shooting.filter((meteor) => now - meteor.born < 900);
    for (const meteor of this.shooting) {
      const age = (now - meteor.born) / 900;
      const x = meteor.x + meteor.vx * (now - meteor.born);
      const y = meteor.y + meteor.vy * (now - meteor.born);
      const tail = 110;
      const gradient = context.createLinearGradient(x, y, x - meteor.vx * tail, y - meteor.vy * tail);
      gradient.addColorStop(0, rgba(this.palette.foreground, 0.9 * (1 - age)));
      gradient.addColorStop(1, rgba(this.palette.foreground, 0));
      context.strokeStyle = gradient;
      context.lineWidth = 1.4;
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(x - meteor.vx * tail, y - meteor.vy * tail);
      context.stroke();
    }
    if (this.shooting.length > 0) this.dirty = true;
  }
}
