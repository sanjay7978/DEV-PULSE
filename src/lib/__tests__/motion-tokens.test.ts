import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Motion stays in three families (entrance, interaction, celebration) by
 * using shared tokens: CSS curves in globals.css, springs in
 * components/motion/tokens.ts. This fails when a file brings its own.
 */

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "__tests__" ? [] : sourceFiles(path);
    return /\.(tsx?|css)$/.test(name) ? [path] : [];
  });
}

const TOKEN_FILES = new Set([join("src", "app", "globals.css"), join("src", "components", "motion", "tokens.ts")]);
// README cards are standalone SVGs served to GitHub: they can't read the app's CSS variables.
const STANDALONE = new Set([join("src", "lib", "readme-cards.ts")]);
const files = sourceFiles("src").filter((file) => !STANDALONE.has(file));

function offenders(pattern: RegExp, allowed = TOKEN_FILES): string[] {
  return files.filter((file) => !allowed.has(file) && pattern.test(readFileSync(file, "utf8")));
}

describe("motion tokens", () => {
  it("no easing curve is written out outside the tokens", () => {
    expect(offenders(/cubic-bezier\(/)).toEqual([]);
  });

  it("globals.css defines each curve once, in the token block", () => {
    const css = readFileSync(join("src", "app", "globals.css"), "utf8");
    expect(css.match(/cubic-bezier\(/g)).toHaveLength(3);
  });

  it("springs come from motion/tokens.ts", () => {
    expect(offenders(/stiffness\s*:/)).toEqual([]);
  });

  it("loading placeholders use the skeleton shimmer, and dialogs the shared entrance", () => {
    expect(offenders(/\banimate-(pulse|in)\b/, new Set())).toEqual([]);
  });
});
