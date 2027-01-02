#!/usr/bin/env node
/**
 * Turns the recorded demo (test-results/demo/raw.webm, from e2e/demo.spec.ts)
 * into the files the site and README use:
 *   public/demo/devpulse-demo.mp4   H.264, for the landing page and the README link
 *   public/demo/devpulse-demo.webm  VP9, smaller, preferred by browsers that play it
 *   public/demo/poster.jpg          the frame shown before playback
 *   docs/demo.gif                   the README preview (one part, smaller)
 * Needs ffmpeg on the PATH. Run through `npm run demo:video`.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, statSync } from "node:fs";

const RAW = "test-results/demo/raw.webm";
const OUT = "public/demo";
/** Skip the blank first moment of the recording; the script itself is paced to about a minute. */
const START = "0.8";
const LENGTH = "80";
/** The poster: the constellation with a star's details open. */
const POSTER_AT = "15.9";
/** The README GIF: from the open report to the code behind a skill. The README hero already shows the landing headline. */
const GIF_START = "7.2";
const GIF_LENGTH = "16.2";

if (!existsSync(RAW)) {
  console.error(`No recording at ${RAW}. Run: DEMO=1 npx playwright test e2e/demo.spec.ts`);
  process.exit(1);
}
mkdirSync(OUT, { recursive: true });

const ffmpeg = (args) => execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...args], { stdio: "inherit" });
const trim = ["-ss", START, "-t", LENGTH, "-i", RAW];

ffmpeg([...trim, "-an", "-c:v", "libx264", "-preset", "slow", "-crf", "26", "-pix_fmt", "yuv420p", "-movflags", "+faststart", `${OUT}/devpulse-demo.mp4`]);
ffmpeg([...trim, "-an", "-c:v", "libvpx-vp9", "-crf", "38", "-b:v", "0", "-row-mt", "1", `${OUT}/devpulse-demo.webm`]);
ffmpeg(["-ss", POSTER_AT, "-i", RAW, "-frames:v", "1", "-q:v", "3", `${OUT}/poster.jpg`]);
ffmpeg([
  "-ss", GIF_START, "-t", GIF_LENGTH, "-i", RAW,
  "-vf", "fps=8,scale=640:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=160:stats_mode=full[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle",
  "docs/demo.gif",
]);

for (const file of [`${OUT}/devpulse-demo.mp4`, `${OUT}/devpulse-demo.webm`, `${OUT}/poster.jpg`, "docs/demo.gif"]) {
  console.log(`${file}  ${(statSync(file).size / 1024 / 1024).toFixed(2)} MB`);
}
