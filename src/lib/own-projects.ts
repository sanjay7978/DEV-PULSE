import type { AnalysisResult } from "@/lib/schemas";

/** The share of commits a developer needs before a repo counts as their own work. */
export const OWN_SHARE = 0.75;

/** Original repos the developer mostly wrote themselves. */
export function ownOriginals(report: Pick<AnalysisResult, "projects">) {
  return report.projects.filter((project) => project.classification === "original" && (project.authoredShare ?? 1) >= OWN_SHARE);
}
