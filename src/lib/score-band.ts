/** Neutral bands: they describe how much public evidence exists, not a person's worth. */
export function scoreBand(score: number): string {
  if (score >= 75) return "Strong public evidence";
  if (score >= 50) return "Solid public evidence";
  if (score >= 25) return "Developing public evidence";
  return "Limited public evidence";
}
