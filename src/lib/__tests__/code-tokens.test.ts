import { describe, expect, it } from "vitest";
import { languageForPath, tokenizeLine } from "@/lib/code-tokens";

const kinds = (line: string, language: Parameters<typeof tokenizeLine>[1]) => tokenizeLine(line, language).filter((token) => token.text.trim()).map((token) => [token.kind, token.text.trim()]);

describe("code tokens", () => {
  it("picks a language from the path", () => {
    expect(languageForPath("package.json")).toBe("json");
    expect(languageForPath(".github/workflows/ci.yml")).toBe("yaml");
    expect(languageForPath("tests/test_x.py")).toBe("python");
    expect(languageForPath("src/a.test.tsx")).toBe("js");
    expect(languageForPath("Dockerfile")).toBe("docker");
    expect(languageForPath("requirements.txt")).toBe("requirements");
    expect(languageForPath("LICENSE")).toBe("text");
  });

  it("colors JSON keys, strings and numbers", () => {
    expect(kinds('  "react": "^18.3.1",', "json")).toEqual([
      ["key", '"react"'],
      ["punct", ":"],
      ["string", '"^18.3.1"'],
      ["punct", ","],
    ]);
  });

  it("colors YAML keys and keeps # inside strings out of comments", () => {
    expect(kinds('      - run: echo "#1" # build', "yaml")).toEqual([
      ["plain", "-"],
      ["key", "run"],
      ["punct", ":"],
      ["plain", "echo"],
      ["string", '"#1"'],
      ["comment", "# build"],
    ]);
  });

  it("colors Python keywords and comments", () => {
    const tokens = kinds("def test_x():  # check", "python");
    expect(tokens[0]).toEqual(["keyword", "def"]);
    expect(tokens.at(-1)).toEqual(["comment", "# check"]);
  });

  it("keeps the text intact", () => {
    const line = '    "test": "vitest run", // ok';
    expect(tokenizeLine(line, "js").map((token) => token.text).join("")).toBe(line);
  });
});
