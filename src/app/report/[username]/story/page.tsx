import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { AppShell } from "@/components/shell/app-shell";
import { StoryPage } from "@/components/story/story-page";
import { getStoredReport } from "@/lib/analysis-cache";
import { getSessionUser } from "@/lib/auth";
import { originStory, storyWords } from "@/lib/origin-story";
import { githubUsernameSchema } from "@/lib/schemas";
import { decodeParam } from "@/lib/route-param";

type Params = Promise<{ username: string }>;

const loadReport = cache(async (raw: string) => {
  const parsed = githubUsernameSchema.safeParse(decodeParam(raw));
  if (!parsed.success) return { username: null, report: null };
  return { username: parsed.data, report: await getStoredReport(parsed.data) };
});

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { report } = await loadReport((await params).username);
  const robots = { index: false, follow: false };
  if (!report) return { title: "Year in code not found", robots };
  const story = originStory(report);
  const { title } = storyWords(story);
  const description = story.span
    ? `${story.span.label} of building: ${story.today.projects} original projects and ${story.today.technologies} skills proven in code. DevPulse Year in code.`
    : "DevPulse Year in code: a developer's journey, told by the code.";
  return { title, description, robots, openGraph: { title: `${title} · DevPulse`, description, type: "profile" }, twitter: { card: "summary_large_image", title: `${title} · DevPulse`, description } };
}

/** Year in code, from the stored report. Old /wrapped links redirect here with #play. */
export default async function YearInCodePage({ params }: { params: Params }) {
  const { username, report } = await loadReport((await params).username);
  if (!username) notFound();
  if (!report) redirect(`/report/${encodeURIComponent(username.toLowerCase())}`);
  const user = await getSessionUser();
  const slug = report.profile.username.toLowerCase();
  const urls = new Map(report.projects.map((project) => [project.name, project.url]));
  return (
    <AppShell user={user}>
      <StoryPage
        story={originStory(report)}
        reportPath={`/report/${slug}`}
        repoUrl={(repo) => urls.get(repo) ?? null}
        year={
          report.activity
            ? {
                report: { profile: report.profile, score: report.score, activity: report.activity, projects: report.projects, languageShare: report.languageShare, technologies: report.technologies },
                cardUrl: `/api/wrapped/${slug}/card`,
                shareUrl: `/report/${slug}/story`,
              }
            : undefined
        }
        reportUrl={`/report/${slug}`}
      />
    </AppShell>
  );
}
