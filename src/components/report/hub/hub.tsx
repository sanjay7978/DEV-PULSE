import { AlertTriangle } from "lucide-react";
import { Reveal } from "@/components/ui/reveal";
import type { RoleId } from "@/engine/roles";
import { AchievementsTab } from "@/components/achievements/achievements-tab";
import { CardReveal } from "@/components/card/card-reveal";
import { achievements, achievementSummary } from "@/lib/achievements";
import { buildConstellation } from "@/lib/constellation";
import { devCard } from "@/lib/dev-card";
import type { AnalysisResult } from "@/types";
import { CodeConstellation } from "../constellation/constellation";
import { ProofProvider } from "../proof/proof-context";
import { ProofDrawer } from "../proof/proof-drawer";
import { XrayView } from "../xray/xray-view";
import { WrappedPlayer } from "../../wrapped/wrapped-player";
import { SymphonyPlayer } from "../../symphony/symphony-player";
import { RoastDialog } from "../../roast/roast-dialog";
import { roastLines } from "@/lib/roast";
import { ChatTab } from "./chat";
import { Hero } from "./hero";
import { InterviewTab } from "./interview";
import { JobFitTab } from "./job-fit";
import { OverviewTab } from "./overview";
import { ProjectsTab } from "./projects";
import { ReportTabs, type TabPanel } from "./report-tabs";
import { ResumeTab } from "./resume-tab";
import { SkillsTab } from "./skills";
import { CodeTab } from "./code";
import { RoadmapTab } from "./roadmap-tab";
import { Showcase } from "./showcase";
import { ToolsDock } from "./tools-dock";

export interface HubProps {
  result: AnalysisResult;
  /** Shows the share button and keeps the tab in the URL; off for the static demo. */
  shareable?: boolean;
  /** Heading level of the person's name (h1 on the report page, h2 when embedded). */
  headingLevel?: "h1" | "h2";
  /** Role weighting to show first (from ?role=). */
  initialRole?: RoleId;
  /** Show the signed-in tools: job fit, resume check, interview questions, and chat. */
  interviewQuestions?: boolean;
  /** Show score history (fetched client-side); off for the static demo. */
  history?: boolean;
  /** Whether the viewer is signed in; changes what locked tabs offer on the static demo. */
  viewerSignedIn?: boolean;
  /** "Show me the code" buttons; needs a stored report on the server, so it's off for the static demo. */
  proofs?: boolean;
}

/**
 * The developer hub: a hero with the score, then a tab per part of the
 * report. Pure presentation: used by the dashboard, the public
 * /report/[username] page, and the landing-page demo.
 */
export function Hub({
  result,
  shareable = true,
  headingLevel = "h2",
  initialRole = "general",
  interviewQuestions = false,
  history = true,
  viewerSignedIn = interviewQuestions,
  proofs = shareable,
}: HubProps) {
  const { profile, repoStats } = result;
  const username = profile.username;
  // Keep a valid heading outline whether the report is the page (h1) or embedded (h2).
  const Section = headingLevel === "h1" ? "h2" : "h3";
  const Sub = headingLevel === "h1" ? "h3" : "h4";
  const tools = { available: interviewQuestions, viewerSignedIn };
  const constellation = buildConstellation(result);
  // Phones get a taller sky, so stars are big enough to tap.
  const compactConstellation = buildConstellation(result, { width: 520, height: 600 });

  const storyUrl = shareable ? `/report/${username.toLowerCase()}/story` : "/story/sample";
  const badges = achievements(result);
  const badgeSummary = achievementSummary(badges);

  const panels: TabPanel[] = [
    { id: "overview", content: <OverviewTab key="overview" result={result} Section={Section} Sub={Sub} history={history} recheck={interviewQuestions && shareable} /> },
    { id: "skills", lazy: true, content: <SkillsTab key="skills" result={result} Section={Section} Sub={Sub} /> },
    { id: "projects", lazy: true, content: <ProjectsTab key="projects" result={result} Section={Section} /> },
    { id: "code", lazy: true, content: <CodeTab key="code" result={result} proofs={proofs} Section={Section} /> },
    { id: "roadmap", locked: !interviewQuestions, content: <RoadmapTab key="roadmap" username={username} Section={Section} {...tools} /> },
    { id: "showcase", lazy: true, content: <Showcase key="showcase" username={username} shareable={shareable} storyUrl={storyUrl} /> },
    { id: "achievements", lazy: true, content: <AchievementsTab key="achievements" results={badges} summary={badgeSummary} username={username} Heading={Section} /> },
    { id: "job-fit", locked: !interviewQuestions, content: <JobFitTab key="job-fit" username={username} Section={Section} {...tools} /> },
    { id: "resume", locked: !interviewQuestions, content: <ResumeTab key="resume" username={username} {...tools} /> },
    { id: "interview", locked: !interviewQuestions, content: <InterviewTab key="interview" username={username} report={{ technologies: result.technologies, languageShare: result.languageShare, projects: result.projects, repositories: result.repositories, meta: result.meta, profile: result.profile }} Section={Section} {...tools} /> },
    { id: "chat", locked: !interviewQuestions, content: <ChatTab key="chat" username={username} Section={Section} {...tools} /> },
  ];

  return (
    <ProofProvider report={proofs ? { projects: result.projects, scoring: result.scoring, profile: result.profile } : null}>
    <article aria-labelledby="report-name" className="space-y-6" data-story-url={storyUrl}>
      <Hero result={result} Name={headingLevel} shareable={shareable} initialRole={initialRole} tools={interviewQuestions} badges={badgeSummary} />

      {constellation.stars.length > 0 && (
        <Reveal>
          <CodeConstellation constellation={constellation} compact={compactConstellation} Heading={Section} owner={profile.name ?? profile.username} />
        </Reveal>
      )}

      {repoStats.original === 0 && (
        <div role="status" className="flex items-start gap-3 rounded-lg border border-border bg-muted p-4 text-sm">
          <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" />
          <p>
            No original public repositories were found{repoStats.total > 0 ? " (only forks or empty repositories)" : ""}. The score reflects only what is publicly
            visible; private work isn&apos;t included.
          </p>
        </div>
      )}

      {!result.aiInsightsAvailable && (
        <div role="status" className="flex items-start gap-3 rounded-lg border border-border bg-muted p-4 text-sm">
          <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" />
          <p>
            AI insights weren&apos;t available for this analysis, so the written insights below come from DevPulse&apos;s scoring rules. The score and evidence are complete.
          </p>
        </div>
      )}

      {/* The dock is sticky inside this block, so it can't reach past the tabs onto the disclaimer. */}
      <div>
        <ReportTabs syncHash={shareable} panels={panels} />
        {shareable && <ToolsDock username={username} signedIn={viewerSignedIn} />}
      </div>

      <p className="px-1 text-xs leading-5 text-subtle-foreground">
        DevPulse reports are automated assessments of public GitHub data only. They don&apos;t see private work, can&apos;t judge code quality line by line, and
        shouldn&apos;t be used as the sole basis for a hiring decision.
      </p>
    </article>
      {proofs && <ProofDrawer signedIn={viewerSignedIn} syncHash={shareable} />}
      {proofs && <XrayView username={username} signedIn={viewerSignedIn} syncHash={shareable} />}
      <CardReveal
        card={devCard(result)}
        sky={buildConstellation(result, { width: 640, height: 360 })}
        id={`card-${username.toLowerCase()}`}
        imageUrl={shareable ? `/api/card/${username.toLowerCase()}` : "/api/card/sample"}
        shareUrl={shareable ? `/report/${username.toLowerCase()}/card` : "/#sample"}
      />
      <WrappedPlayer
        report={{
          profile: result.profile,
          score: result.score,
          activity: result.activity,
          projects: result.projects,
          languageShare: result.languageShare,
          technologies: result.technologies,
        }}
        cardUrl={shareable ? `/api/wrapped/${username.toLowerCase()}/card` : "/api/wrapped/sample-card"}
        shareUrl={shareable ? `/report/${username.toLowerCase()}/wrapped` : "/#sample"}
        storyUrl={storyUrl}
      />
      <SymphonyPlayer
        report={{ profile: result.profile, score: result.score, activity: result.activity, languageShare: result.languageShare, technologies: result.technologies }}
        shareUrl={shareable ? `/report/${username.toLowerCase()}/symphony` : "/#sample"}
      />
      <RoastDialog username={username} shareable={shareable} lines={{ roast: roastLines(result, "roast"), toast: roastLines(result, "toast") }} />
    </ProofProvider>
  );
}
