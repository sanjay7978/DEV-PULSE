import { readFile } from "node:fs/promises";
import { join } from "node:path";

/** The site's own fonts for `next/og` images. Server only; next.config.ts ships the files with the routes that use them. */

const FONTS = [
  { name: "Geist", file: "Geist-Regular.ttf", weight: 400 },
  { name: "Geist", file: "Geist-SemiBold.ttf", weight: 600 },
  { name: "Instrument Serif", file: "InstrumentSerif-Regular.ttf", weight: 400 },
] as const;

const load = () =>
  Promise.all(FONTS.map(async ({ name, file, weight }) => ({ name, weight, style: "normal" as const, data: await readFile(join(process.cwd(), "src/assets/fonts", file)) })));

let fonts: ReturnType<typeof load> | null = null;

export function shareFonts(): ReturnType<typeof load> {
  fonts ??= load().catch((error) => {
    fonts = null;
    throw error;
  });
  return fonts;
}
