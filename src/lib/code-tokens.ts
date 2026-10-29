/**
 * A tiny line tokenizer for the proof drawer's code view: just enough color
 * for JSON, YAML, TOML, Python, JavaScript/TypeScript, Dockerfiles and
 * requirements files. Pure, no dependency; anything it doesn't know is plain.
 */

export type TokenKind = "plain" | "comment" | "string" | "key" | "number" | "keyword" | "punct";

export interface Token {
  text: string;
  kind: TokenKind;
}

export type CodeLanguage = "json" | "yaml" | "toml" | "python" | "js" | "docker" | "requirements" | "text";

export function languageForPath(path: string): CodeLanguage {
  const name = path.split("/").pop()?.toLowerCase() ?? "";
  if (name.endsWith(".json")) return "json";
  if (/\.ya?ml$/.test(name)) return "yaml";
  if (name.endsWith(".toml") || name.endsWith(".ini") || name.endsWith(".cfg")) return "toml";
  if (name.endsWith(".py")) return "python";
  if (/\.[cm]?[jt]sx?$/.test(name)) return "js";
  if (name === "dockerfile" || name.endsWith(".dockerfile")) return "docker";
  if (name.endsWith(".txt")) return "requirements";
  return "text";
}

const KEYWORDS: Partial<Record<CodeLanguage, RegExp>> = {
  python: /^(def|class|import|from|return|assert|if|else|elif|for|in|with|as|async|await|None|True|False|raise|try|except|pass|lambda|yield)$/,
  js: /^(import|from|export|default|const|let|var|function|return|if|else|for|of|in|async|await|new|class|extends|true|false|null|undefined|describe|it|test|expect|type|interface)$/,
  docker: /^(FROM|RUN|CMD|COPY|ADD|WORKDIR|ENV|EXPOSE|ENTRYPOINT|ARG|USER|VOLUME|LABEL|AS)$/,
  yaml: /^(true|false|null|on)$/,
  json: /^(true|false|null)$/,
  toml: /^(true|false)$/,
};

const COMMENT_START: Partial<Record<CodeLanguage, RegExp>> = {
  yaml: /(^|\s)#/,
  toml: /(^|\s)#/,
  python: /(^|\s)#/,
  docker: /(^|\s)#/,
  requirements: /(^|\s)#/,
  js: /\/\//,
};

/** Splits off a trailing comment, ignoring comment markers inside strings. */
function splitComment(line: string, language: CodeLanguage): [string, string] {
  const marker = COMMENT_START[language];
  if (!marker) return [line, ""];
  let quote: string | null = null;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (quote) {
      if (char === "\\") index += 1;
      else if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'" || (char === "`" && language === "js")) {
      quote = char;
      continue;
    }
    const startsComment = language === "js" ? line.startsWith("//", index) : char === "#" && (index === 0 || /\s/.test(line[index - 1]));
    if (startsComment) return [line.slice(0, index), line.slice(index)];
  }
  return [line, ""];
}

const TOKEN = /("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)|(\b\d+(?:\.\d+)*\b)|([A-Za-z_$][\w$-]*)|([{}[\]():,=;<>.^~*|&+-]+)|(\s+)|(.)/g;

export function tokenizeLine(line: string, language: CodeLanguage): Token[] {
  const [code, comment] = splitComment(line, language);
  const tokens: Token[] = [];

  // YAML and TOML keys at the start of a line ("  runs-on:", "name =").
  let rest = code;
  const keyMatch = language === "yaml" ? code.match(/^(\s*-?\s*)([\w.-]+)(\s*:)/) : language === "toml" ? code.match(/^(\s*)([\w.-]+)(\s*=)/) : null;
  if (keyMatch) {
    if (keyMatch[1]) tokens.push({ text: keyMatch[1], kind: "plain" });
    tokens.push({ text: keyMatch[2], kind: "key" });
    tokens.push({ text: keyMatch[3], kind: "punct" });
    rest = code.slice(keyMatch[0].length);
  }

  for (const match of rest.matchAll(TOKEN)) {
    const [text, string, number, word, punct] = match;
    if (string) {
      // A JSON string followed by ":" is a key.
      const after = rest.slice((match.index ?? 0) + text.length);
      tokens.push({ text, kind: language === "json" && /^\s*:/.test(after) ? "key" : "string" });
    } else if (number) tokens.push({ text, kind: "number" });
    else if (word) tokens.push({ text, kind: KEYWORDS[language]?.test(word) ? "keyword" : "plain" });
    else if (punct) tokens.push({ text, kind: "punct" });
    else tokens.push({ text, kind: "plain" });
  }
  if (comment) tokens.push({ text: comment, kind: "comment" });

  // Merge neighbors of the same kind to keep the DOM small.
  return tokens.reduce<Token[]>((merged, token) => {
    const last = merged.at(-1);
    if (last && last.kind === token.kind) last.text += token.text;
    else merged.push({ ...token });
    return merged;
  }, []);
}
