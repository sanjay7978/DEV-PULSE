/**
 * Viva questions and feedback name code in backticks ("why `parse()` here?").
 * `splitCode` drops the backticks and remembers where the code was, so the
 * text can be spoken and typed in naturally and still be drawn in mono.
 */

export function splitCode(raw: string): { text: string; code: Array<[number, number]> } {
  const parts = raw.split("`");
  // An unmatched backtick: keep the text as written.
  if (parts.length % 2 === 0) return { text: raw, code: [] };
  let text = "";
  const code: Array<[number, number]> = [];
  parts.forEach((part, index) => {
    if (index % 2 === 1 && part) code.push([text.length, text.length + part.length]);
    text += part;
  });
  return { text, code };
}

export interface CodeSegment {
  text: string;
  code: boolean;
  /** Past `shown`: not typed in yet. */
  pending: boolean;
}

/** The text split into plain/code runs, with everything past `shown` marked pending. */
export function codeSegments(text: string, code: Array<[number, number]>, shown = text.length): CodeSegment[] {
  const cuts = new Set([0, text.length, Math.min(Math.max(shown, 0), text.length)]);
  for (const [start, end] of code) {
    cuts.add(start);
    cuts.add(end);
  }
  const points = [...cuts].sort((a, b) => a - b);
  const segments: CodeSegment[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [from, to] = [points[i], points[i + 1]];
    if (from === to) continue;
    segments.push({ text: text.slice(from, to), code: code.some(([start, end]) => from >= start && to <= end), pending: from >= shown });
  }
  return segments;
}

export const CODE_CLASS = "rounded bg-night-foreground/10 px-1 font-mono text-[0.85em]";

/** Static text with `code` drawn in mono (hook-free); `codeClassName` for surfaces other than the night one. */
export function CodeText({ text, codeClassName = CODE_CLASS }: { text: string; codeClassName?: string }) {
  const { text: plain, code } = splitCode(text);
  return (
    <>
      {codeSegments(plain, code).map((segment, index) =>
        segment.code ? (
          <code key={index} className={codeClassName}>
            {segment.text}
          </code>
        ) : (
          <span key={index}>{segment.text}</span>
        ),
      )}
    </>
  );
}
