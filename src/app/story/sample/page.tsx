import type { Metadata } from "next";
import { AppShell } from "@/components/shell/app-shell";
import { StoryPage } from "@/components/story/story-page";
import demoReport from "@/demo/demo-report.json";
import { getSessionUser } from "@/lib/auth";
import { originStory } from "@/lib/origin-story";
import { analysisResultSchema } from "@/lib/schemas";

export const metadata: Metadata = { title: "Sample origin story", robots: { index: false } };

const demo = analysisResultSchema.parse(demoReport);

/** The landing sample's origin story (the sample isn't a stored report, so it has its own page). */
export default async function SampleStoryPage() {
  const user = await getSessionUser();
  const urls = new Map(demo.projects.map((project) => [project.name, project.url]));
  return (
    <AppShell user={user}>
      <StoryPage
        story={originStory(demo)}
        reportPath={null}
        repoUrl={(repo) => urls.get(repo) ?? null}
        links={{ report: "/#sample", wrapped: null, symphony: null }}
        storyUrl="/story/sample"
        year={
          demo.activity
            ? {
                report: { profile: demo.profile, score: demo.score, activity: demo.activity, projects: demo.projects, languageShare: demo.languageShare, technologies: demo.technologies },
                cardUrl: "/api/wrapped/sample-card",
                shareUrl: "/#sample",
              }
            : undefined
        }
      />
    </AppShell>
  );
}
