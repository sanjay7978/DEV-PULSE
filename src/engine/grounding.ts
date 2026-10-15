import { aliasPattern } from "./facts";
import { EXTRA_GROUNDING_TERMS, TECH_RULES } from "./rules";

/**
 * Hallucination check for LLM output. Builds a vocabulary of technology
 * names, then reports any that appear in a piece of text but aren't in the
 * allowed set (technologies actually detected for this profile).
 */

export interface VocabularyEntry {
  canonical: string;
  patterns: RegExp[];
}

const RULE_VOCABULARY: VocabularyEntry[] = TECH_RULES.map((rule) => ({
  canonical: rule.name,
  patterns: [rule.name, ...rule.aliases].map(aliasPattern),
}));

const EXTRA_VOCABULARY: VocabularyEntry[] = EXTRA_GROUNDING_TERMS.map((term) => ({
  canonical: term,
  patterns: [aliasPattern(term)],
}));

/** Programming languages are grounded via GitHub language stats. */
const LANGUAGE_TERMS = [
  "TypeScript", "JavaScript", "Python", "Java", "Go", "Rust", "C", "C++", "C#", "Ruby", "PHP", "Kotlin", "Swift",
  "Dart", "Scala", "Elixir", "Haskell", "Lua", "R", "Julia", "Shell", "Zig", "Solidity", "Objective-C",
];
const AMBIGUOUS_LANGUAGES = new Set(["Go", "C", "R"]);

export function groundingVocabulary(): VocabularyEntry[] {
  const languages = LANGUAGE_TERMS.filter((term) => !AMBIGUOUS_LANGUAGES.has(term)).map((term) => ({
    canonical: term,
    patterns: [aliasPattern(term)],
  }));
  const seen = new Set<string>();
  return [...RULE_VOCABULARY, ...EXTRA_VOCABULARY, ...languages].filter((entry) => {
    if (seen.has(entry.canonical)) return false;
    seen.add(entry.canonical);
    return true;
  });
}

const VOCABULARY = groundingVocabulary();

/**
 * @param allowed canonical names that are grounded for this profile
 *   (detected technologies, strong or weak, plus languages).
 * @returns canonical names mentioned in `text` that are not allowed.
 */
export function findUngroundedTechnologies(text: string, allowed: Iterable<string>): string[] {
  const allowedSet = new Set([...allowed].map((name) => name.toLowerCase()));
  const found = new Set<string>();
  for (const entry of VOCABULARY) {
    if (allowedSet.has(entry.canonical.toLowerCase())) continue;
    if (entry.patterns.some((pattern) => pattern.test(text))) found.add(entry.canonical);
  }
  return [...found].sort();
}
