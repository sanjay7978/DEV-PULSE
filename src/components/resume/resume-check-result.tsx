import { CircleAlert, CircleCheck, CircleHelp, ExternalLink, Lightbulb, MessageSquareText } from "lucide-react";
import Link from "next/link";
import { PrintButton } from "@/components/report/print-button";
import { ResumeLines } from "@/components/resume/resume-lines";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import type { ProjectCheck, ResumeCheckResult, SkillCheck, SkillDepth } from "@/lib/schemas";
import { cn } from "@/lib/utils";

const DEPTH_LABELS: Record<SkillDepth, string> = {
  production: "Production-grade",
  repeated: "Used repeatedly",
  once: "Used once",
  mentioned: "README only",
  "not-visible": "Not on GitHub",
  "not-checkable": "Can't check",
};

const TECH_STATUS: Record<ProjectCheck["technologies"][number]["status"], { label: string; className: string }> = {
  "in-code": { label: "in code", className: "bg-primary-soft text-primary" },
  mentioned: { label: "README only", className: "bg-warning-soft text-warning" },
  absent: { label: "not in this repo", className: "bg-muted text-muted-foreground" },
  "not-checkable": { label: "can't check", className: "bg-muted text-subtle-foreground" },
};

function SkillList({ items, empty }: { items: SkillCheck[]; empty: string }) {
  if (items.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="space-y-2.5">
      {items.map((skill) => (
        <li key={skill.name} className="text-sm" data-testid="skill-check">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{skill.name}</span>
            <span className="rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">{DEPTH_LABELS[skill.depth]}</span>
          </div>
          <p className="text-xs text-muted-foreground">{skill.note}</p>
        </li>
      ))}
    </ul>
  );
}

function ProjectCard({ project, username }: { project: ProjectCheck; username: string }) {
  const { claim, match } = project;
  const years = claim.year ? (claim.endYear && claim.endYear !== claim.year ? `${claim.year}–${claim.endYear}` : String(claim.year)) : null;
  return (
    <Card className="p-5" data-testid="project-check">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h4 className="font-medium">
            {claim.name}
            {years && <span className="ml-2 text-sm font-normal text-muted-foreground">{years}</span>}
          </h4>
          {claim.summary && <p className="mt-0.5 text-sm text-muted-foreground">{claim.summary}</p>}
        </div>
        {project.backed ? (
          <Badge variant="accent">
            <CircleCheck aria-hidden="true" className="size-3.5" />
            Backed by code
          </Badge>
        ) : (
          <Badge variant="warning">
            <CircleAlert aria-hidden="true" className="size-3.5" />
            {match ? "Partly backed" : "No public repo found"}
          </Badge>
        )}
      </div>

      {match ? (
        <dl className="mt-4 space-y-2 text-sm">
          <div className="flex flex-wrap gap-x-2">
            <dt className="text-muted-foreground">Repository</dt>
            <dd>
              <a href={match.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium hover:underline">
                {username}/{match.repo}
                <ExternalLink aria-hidden="true" className="size-3" />
              </a>
              {match.confidence === "possible" && <span className="ml-2 text-xs text-muted-foreground">(likely match)</span>}
            </dd>
          </div>
          {project.authorship && (
            <div className="flex flex-wrap gap-x-2">
              <dt className="text-muted-foreground">Who built it</dt>
              <dd>{project.authorship.text}</dd>
            </div>
          )}
          {project.timeline && (
            <div className="flex flex-wrap gap-x-2">
              <dt className="text-muted-foreground">Timeline</dt>
              <dd className={cn(project.timeline.status === "mismatch" && "text-warning")}>{project.timeline.text}</dd>
            </div>
          )}
          {project.technologies.length > 0 && (
            <div>
              <dt className="sr-only">Claimed technologies</dt>
              <dd>
                <ul className="mt-1 flex flex-wrap gap-1.5">
                  {project.technologies.map((technology) => (
                    <li key={technology.name} className={cn("rounded-md px-1.5 py-0.5 text-xs", TECH_STATUS[technology.status].className)}>
                      {technology.name} · {TECH_STATUS[technology.status].label}
                    </li>
                  ))}
                </ul>
              </dd>
            </div>
          )}
        </dl>
      ) : (
        <p className="mt-3 text-sm text-muted-foreground">No public repository matches this project. It may be private, team-owned, or under another name.</p>
      )}
    </Card>
  );
}

/**
 * The resume check: summary, projects, suggested lines (when the form that
 * produced the result is available), skills in three groups, what GitHub
 * can't show, and questions for the gaps.
 */
export function ResumeCheckReport({ result, form, sample = false }: { result: ResumeCheckResult; form?: FormData; sample?: boolean }) {
  const { summary } = result;
  return (
    <article className="space-y-8" aria-labelledby="resume-check-title" data-testid="resume-check-result">
      <Card className="p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm font-semibold">Resume vs @{result.username}</p>
            <h2 id="resume-check-title" className="mt-2 text-2xl font-semibold tracking-tight" data-testid="resume-summary">
              {summary.backed} of {summary.checkable} checkable claims are backed by public code
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              {summary.notVisible} not visible on GitHub · {summary.notCheckable} can&apos;t be checked from GitHub (experience, education, soft skills)
            </p>
          </div>
          <div className="flex flex-wrap gap-2" data-print-hide>
            <PrintButton fileName={`DevPulse resume check - ${result.username}`} />
          </div>
        </div>
        {result.extraction.ignoredInstructions > 0 && (
          <p className="mt-4 flex items-start gap-2 rounded-lg bg-warning-soft p-3 text-sm text-warning" role="note" data-testid="ignored-instructions">
            <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            This resume contains {result.extraction.ignoredInstructions === 1 ? "a line" : `${result.extraction.ignoredInstructions} lines`} addressed to AI tools (for example
            &quot;ignore previous instructions&quot;). {result.extraction.ignoredInstructions === 1 ? "It was" : "They were"} removed before checking and had no effect.
          </p>
        )}
        <p className="mt-4 text-xs text-subtle-foreground">
          &quot;Not visible&quot; means no public code shows it, not that the claim is false: it may come from private or work projects.
          {result.extraction.limited && " Claims were read by keyword rules, without AI, so only skills were checked, not projects or experience."}
          {" "}Checked against the analysis of {new Date(result.analyzedAt).toLocaleDateString("en-US", { dateStyle: "medium", timeZone: "UTC" })}.{" "}
          {!sample && <Link href={`/report/${encodeURIComponent(result.username.toLowerCase())}`} className="underline underline-offset-2 hover:text-foreground" data-print-hide>
            Open the full GitHub report
          </Link>}
        </p>
      </Card>

      {result.projects.length > 0 && (
        <section aria-labelledby="resume-projects" className="space-y-3">
          <h3 id="resume-projects" className="text-lg font-semibold">
            Projects
          </h3>
          <div className="grid items-start gap-4 lg:grid-cols-2">
            {result.projects.map((project) => (
              <ProjectCard key={project.claim.name} project={project} username={result.username} />
            ))}
          </div>
        </section>
      )}

      {form && <ResumeLines form={form} username={result.username} />}

      <section aria-labelledby="resume-skills" className="space-y-3">
        <h3 id="resume-skills" className="text-lg font-semibold">
          Skills
        </h3>
        <div className="grid items-start gap-4 lg:grid-cols-3">
          <Card className="p-5" data-testid="skills-backed">
            <h4 className="mb-3 flex items-center gap-2 font-medium">
              <CircleCheck aria-hidden="true" className="size-4 text-primary" />
              Backed by code ({result.skills.backed.length})
            </h4>
            <SkillList items={result.skills.backed} empty="None of the listed skills appear in public code." />
          </Card>
          <Card className="p-5" data-testid="skills-not-visible">
            <h4 className="mb-3 flex items-center gap-2 font-medium">
              <CircleAlert aria-hidden="true" className="size-4 text-warning" />
              Not shown on GitHub ({result.skills.notVisible.length})
            </h4>
            <SkillList items={result.skills.notVisible} empty="Every listed skill has public evidence." />
          </Card>
          <Card className="p-5" data-testid="skills-missing">
            <h4 className="mb-3 flex items-center gap-2 font-medium">
              <Lightbulb aria-hidden="true" className="size-4 text-primary" />
              Missing from the resume ({result.missingFromResume.length})
            </h4>
            {result.missingFromResume.length === 0 ? (
              <p className="text-sm text-muted-foreground">The resume covers everything the code shows most.</p>
            ) : (
              <ul className="space-y-2.5">
                {result.missingFromResume.map((item) => (
                  <li key={item.name} className="text-sm">
                    <span className="font-medium">{item.name}</span>
                    <p className="text-xs text-muted-foreground">Used in {item.repos.join(", ")}</p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </section>

      {(result.skills.notCheckable.length > 0 || result.experience.length > 0) && (
        <section aria-labelledby="resume-uncheckable" className="space-y-3">
          <h3 id="resume-uncheckable" className="flex items-center gap-2 text-lg font-semibold">
            <CircleHelp aria-hidden="true" className="size-4 text-muted-foreground" />
            Can&apos;t be checked from GitHub
          </h3>
          <ul className="flex flex-wrap gap-2 text-sm">
            {result.experience.map((item) => (
              <li key={`${item.title}-${item.organization}`} className="rounded-md bg-muted px-2 py-1">
                {item.title}
                {item.organization ? `, ${item.organization}` : ""}
                {item.startYear ? ` (${item.startYear}${item.endYear && item.endYear !== item.startYear ? `–${item.endYear}` : ""})` : ""}
              </li>
            ))}
            {result.skills.notCheckable.map((skill) => (
              <li key={skill.name} className="rounded-md bg-muted px-2 py-1">
                {skill.name}
              </li>
            ))}
          </ul>
        </section>
      )}

      {result.interviewQuestions.length > 0 && (
        <section aria-labelledby="resume-questions" className="space-y-3">
          <h3 id="resume-questions" className="flex items-center gap-2 text-lg font-semibold">
            <MessageSquareText aria-hidden="true" className="size-4 text-primary" />
            Questions for the gaps
          </h3>
          <ol className="space-y-3">
            {result.interviewQuestions.map((item, index) => (
              <li key={item.question} className="rounded-lg border border-border p-4 text-sm" data-testid="resume-question">
                <p>
                  <span className="mr-2 font-mono text-xs text-subtle-foreground">{index + 1}.</span>
                  {item.question}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">Why: {item.reason}</p>
              </li>
            ))}
          </ol>
        </section>
      )}
    </article>
  );
}
