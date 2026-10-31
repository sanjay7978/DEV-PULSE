import { getStoredReport } from "@/lib/analysis-cache";
import { listRoadmaps } from "@/lib/roadmap-store";
import type { AnalysisResult, RoadmapSummary } from "@/lib/schemas";
import { buildRoadmap } from "@/lib/skill-roadmap";

/** The signed-in user's roadmaps, each with its progress against the latest stored report. */
export async function roadmapSummaries(userId: string): Promise<RoadmapSummary[]> {
  const roadmaps = await listRoadmaps(userId);
  const reports = new Map<string, AnalysisResult | null>();
  for (const username of new Set(roadmaps.map((roadmap) => roadmap.username))) reports.set(username, await getStoredReport(username));
  return roadmaps.map((roadmap) => {
    const report = reports.get(roadmap.username);
    const built = report ? buildRoadmap(roadmap.requirements, report) : null;
    return {
      id: roadmap.id,
      username: report?.profile.username ?? roadmap.username,
      title: roadmap.title,
      source: roadmap.source,
      createdAt: roadmap.createdAt,
      progress: built ? { done: built.completed, total: built.milestones.length } : null,
    };
  });
}
