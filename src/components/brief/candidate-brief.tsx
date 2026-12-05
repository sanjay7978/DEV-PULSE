import { Check, ExternalLink, FileCheck2, FlaskConical, Workflow } from "lucide-react";
import { PrintButton } from "@/components/report/print-button";
import type { BriefData } from "@/lib/recruiter-brief";

/**
 * The recruiter brief: one calm page, built to sit next to an application.
 * Hook-free and server-rendered; prints to a single page.
 */

const formatDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { dateStyle: "medium" });

function Section({ title, children, testId }: { title: string; children: React.ReactNode; testId?: string }) {
  return (
    <section className="brief-section border-t border-border pt-5" data-testid={testId}>
      <h2 className="mb-3 text-sm font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export function CandidateBrief({ brief }: { brief: BriefData }) {
  const { resume } = brief;
  return (
    <article className="candidate-brief mx-auto max-w-3xl space-y-6 rounded-xl bg-card p-6 shadow-card sm:p-10" data-testid="candidate-brief">
      <header className="flex flex-wrap items-start gap-5">
        {/* eslint-disable-next-line @next/next/no-img-element -- GitHub avatars; sized and decorative */}
        <img src={brief.avatarUrl} alt="" width={72} height={72} className="size-[72px] rounded-full border border-border" />
        <div className="min-w-0 flex-1">
          <p className="font-mono text-xs text-subtle-foreground">Candidate brief</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">{brief.name}</h1>
          <a href={brief.url} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 font-mono text-sm text-accent hover:underline">
            github.com/{brief.username}
            <ExternalLink aria-hidden="true" className="size-3" />
          </a>
        </div>
        <div className="flex gap-6 text-right">
          <div>
            <p className="font-display text-4xl font-semibold tabular-nums" data-testid="brief-score">
              {brief.score}
              <span className="text-base font-normal text-subtle-foreground">/100</span>
            </p>
            <p className="text-xs text-muted-foreground">DevPulse score</p>
          </div>
          {brief.role && (
            <div>
              <p className="font-display text-4xl font-semibold tabular-nums">
                {brief.role.score}
                <span className="text-base font-normal text-subtle-foreground">/100</span>
              </p>
              <p className="text-xs text-muted-foreground">{brief.role.label} weighting</p>
            </div>
          )}
        </div>
      </header>

      <p className="text-sm leading-6 text-muted-foreground">{brief.summary}</p>

      <dl className="grid grid-cols-3 gap-3">
        {brief.facts.map((fact) => (
          <div key={fact.id} className="rounded-lg border border-border px-3 py-2">
            <dt className="text-xs text-muted-foreground">{fact.label}</dt>
            <dd className="mt-0.5 text-lg font-semibold tabular-nums">
              {fact.id === "language" ? fact.text : fact.value}
              {fact.id === "activity" && <span className="text-sm font-normal text-subtle-foreground"> / {fact.of}</span>}
            </dd>
          </div>
        ))}
      </dl>

      <Section title="Strongest evidence" testId="brief-projects">
        <ul className="space-y-3">
          {brief.projects.map((project) => (
            <li key={project.name} className="brief-project rounded-lg border border-border p-3" data-testid="brief-project">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <a href={project.url} target="_blank" rel="noreferrer" className="font-mono text-sm font-semibold hover:text-accent">
                  {project.name}
                </a>
                <span className="flex items-center gap-3 text-xs text-muted-foreground">
                  {project.tests && (
                    <span className="inline-flex items-center gap-1">
                      <FlaskConical aria-hidden="true" className="size-3.5" /> Tests
                    </span>
                  )}
                  {project.ci && (
                    <span className="inline-flex items-center gap-1">
                      <Workflow aria-hidden="true" className="size-3.5" /> CI
                    </span>
                  )}
                  {project.commits !== null && <span>{project.commits} commits</span>}
                </span>
              </div>
              {project.description && <p className="mt-1 text-sm text-muted-foreground">{project.description}</p>}
              {project.technologies.length > 0 && <p className="mt-1.5 text-xs text-muted-foreground">{project.technologies.join(" · ")}</p>}
              {project.proofs.length > 0 && (
                <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs" data-print-hide>
                  <span className="text-subtle-foreground">See the code:</span>
                  {project.proofs.map((proof) => (
                    <a key={proof.href} href={proof.href} className="text-accent hover:underline" data-testid="brief-proof">
                      {proof.label}
                    </a>
                  ))}
                </p>
              )}
            </li>
          ))}
        </ul>
      </Section>

      <Section title="How the score is built">
        <ul className="grid gap-x-8 gap-y-2 sm:grid-cols-2">
          {brief.categories.map((category) => (
            <li key={category.id}>
              <div className="flex justify-between text-xs">
                <span>{category.label}</span>
                <span className="font-mono tabular-nums text-muted-foreground">
                  {category.score}/{category.max}
                </span>
              </div>
              <div className="mt-1 h-1.5 rounded-full bg-muted">
                <div className="h-full rounded-full bg-primary" style={{ width: `${Math.round((category.score / Math.max(1, category.max)) * 100)}%` }} />
              </div>
            </li>
          ))}
        </ul>
        {brief.trend && (
          <p className="mt-3 text-sm text-muted-foreground" data-testid="brief-trend">
            {brief.trend}
          </p>
        )}
      </Section>

      {resume && (
        <Section title="Resume check" testId="brief-resume">
          <p className="text-sm">
            <span className="font-semibold" data-testid="brief-resume-summary">
              {resume.summary.backed} of {resume.summary.checkable} checkable claims (skills and projects) backed by code
            </span>
            {resume.summary.notVisible > 0 && <span className="text-muted-foreground">; {resume.summary.notVisible} not visible in public repos</span>}.
          </p>
          {resume.backed.length > 0 && (
            <p className="mt-2 flex flex-wrap gap-1.5">
              {resume.backed.slice(0, 14).map((skill) => (
                <span key={skill.name} className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2 py-0.5 text-xs text-primary">
                  <Check aria-hidden="true" className="size-3" />
                  {skill.name}
                </span>
              ))}
            </p>
          )}
          {resume.projects.length > 0 && (
            <ul className="mt-3 space-y-1.5 text-sm">
              {resume.projects.slice(0, 6).map((project) => (
                <li key={project.name} className="flex gap-2">
                  <FileCheck2 aria-hidden="true" className={`mt-0.5 size-4 shrink-0 ${project.backed ? "text-primary" : "text-subtle-foreground"}`} />
                  <span>
                    <span className="font-medium">{project.name}</span>
                    {project.repo ? (
                      <span className="text-muted-foreground">
                        {" "}
                        → <span className="font-mono text-xs">{project.repo}</span>
                        {project.authorship ? `. ${project.authorship}` : ""}
                      </span>
                    ) : (
                      <span className="text-muted-foreground"> → no matching public repo</span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs text-subtle-foreground">
            Checked on {formatDate(resume.checkedAt)} against @{brief.username}&apos;s public code. The resume links to this GitHub account. The resume itself isn&apos;t
            stored, only this result.
          </p>
        </Section>
      )}

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5 text-xs text-subtle-foreground">
        <p>
          Generated by DevPulse from public GitHub data on {formatDate(brief.analyzedAt)}. Every number comes from code, not keywords.{" "}
          <a href={brief.reportPath} className="text-accent hover:underline" data-print-hide>
            Full report
          </a>
        </p>
        <div data-print-hide>
          <PrintButton fileName={`${brief.username} - candidate brief`} />
        </div>
      </footer>
    </article>
  );
}
