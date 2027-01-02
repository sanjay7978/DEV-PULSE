import type { Metadata } from "next";
import { AppShell } from "@/components/shell/app-shell";
import { StoryPage } from "@/components/story/story-page";
import demoMilestones from "@/demo/demo-milestones.json";
import demoReport from "@/demo/demo-report";
import { getSessionUser } from "@/lib/auth";
import { devCard } from "@/lib/dev-card";
import { milestonesSchema } from "@/lib/milestones";
import { originStory } from "@/lib/origin-story";
import { analysisResultSchema } from "@/lib/schemas";
import { thenNow } from "@/lib/then-now";

export const metadata: Metadata = { title: "Sample year in code", robots: { index: false } };

const demo = analysisResultSchema.parse(demoReport);
const milestones = milestonesSchema.parse(demoMilestones);
const story = originStory(demo, milestones);

/** The landing sample's Year in code (the sample isn't a stored report, so it has its own page). */
export default async function SampleStoryPage() {
  const user = await getSessionUser();
  const urls = new Map(demo.projects.map((project) => [project.name, project.url]));
  return (
    <AppShell user={user}>
      <StoryPage
        story={story}
        card={devCard(demo)}
        pair={thenNow(story, milestones)}
        reportPath={null}
        repoUrl={(repo) => urls.get(repo) ?? null}
        reportUrl="/#sample"
        year={
          demo.activity
            ? {
                report: { profile: demo.profile, score: demo.score, activity: demo.activity, projects: demo.projects, languageShare: demo.languageShare, technologies: demo.technologies },
                cardUrl: "/api/wrapped/sample-card",
                shareUrl: "/story/sample",
              }
            : undefined
        }
      />
    </AppShell>
  );
}
