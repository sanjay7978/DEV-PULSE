/**
 * Language share helpers. Always sort by share when reading: objects stored
 * in Postgres JSONB (the analysis cache) don't keep key order, so
 * Object.keys(languageShare) is NOT ordered by share after a cache round-trip.
 */

export function sortedLanguages(share: Record<string, number>): Array<[string, number]> {
  return Object.entries(share).sort(([a, x], [b, y]) => y - x || a.localeCompare(b));
}

/** Top programming languages (markup like HTML/CSS/EJS excluded), largest share first. */
export function topProgrammingLanguages(
  input: { languageShare: Record<string, number>; technologies: Array<{ name: string; category: string }> },
  limit = 3,
): string[] {
  const programming = new Set(input.technologies.filter((technology) => technology.category === "language").map((technology) => technology.name));
  return sortedLanguages(input.languageShare)
    .filter(([language]) => programming.has(language))
    .slice(0, limit)
    .map(([language]) => language);
}
