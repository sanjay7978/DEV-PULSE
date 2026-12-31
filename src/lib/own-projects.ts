import type { AnalysisResult } from "@/lib/schemas";

/** The share of commits a developer needs before a repo counts as their own work. */
export const OWN_SHARE = 0.75;

/** Original repos the developer mostly wrote themselves. */
export function ownOriginals(report: Pick<AnalysisResult, "projects">) {
  return report.projects.filter((project) => project.classification === "original" && (project.authoredShare ?? 1) >= OWN_SHARE);
}

/** Projects to offer an X-ray of, best first: their own originals by commits (never the profile README repo), then the rest. Forks are left out. */
export function xrayProjects(report: Pick<AnalysisResult, "projects"> & { profile: { username: string } }): string[] {
  const own = new Set(ownOriginals(report).map((project) => project.name));
  const profileRepo = report.profile.username.toLowerCase();
  return report.projects
    .filter((project) => project.classification !== "fork" && project.name.toLowerCase() !== profileRepo)
    .sort((a, b) => Number(own.has(b.name)) - Number(own.has(a.name)) || (b.commits ?? 0) - (a.commits ?? 0) || a.name.localeCompare(b.name))
    .map((project) => project.name);
}
