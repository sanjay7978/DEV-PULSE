"use client";

import { Check, ClipboardList, RotateCcw } from "lucide-react";
import { useState } from "react";
import { ProofButton } from "@/components/report/proof/proof-context";
import { ResumeLines } from "@/components/resume/resume-lines";
import { MakeRoadmapButton } from "@/components/roadmap/make-roadmap-button";
import { Button } from "@/components/ui/button";
import { CountUp } from "@/components/ui/count-up";
import { toast } from "@/components/ui/toast";
import type { ThreeWayMatchResult, ThreeWayRegion, ThreeWayRequirement } from "@/lib/schemas";
import { checklistText } from "@/lib/three-way-match";
import { cn } from "@/lib/utils";
import { CIRCLE_COLORS, REGION_COLORS, REGION_LABELS, rowId, Venn } from "./venn";

const SOURCE_LABELS: Record<ThreeWayMatchResult["jobSource"], string> = {
  gemini: "Google Gemini",
  openrouter: "OpenRouter",
  rules: "DevPulse keyword rules (no AI)",
};

const REGIONS: Array<{ id: ThreeWayRegion; title: string; blurb: string }> = [
  { id: "proven", title: "Proven", blurb: "On your resume and in your code. Lead with these." },
  { id: "hidden", title: "Hidden strengths", blurb: "Your code shows them; your resume doesn't say so. Add them." },
  { id: "unbacked", title: "Unbacked claims", blurb: "On your resume, not in public code. Expect questions." },
  { id: "gap", title: "Gaps", blurb: "The job asks; neither shows it. Learn or build these." },
];

function Score({ label, value, hint, color }: { label: string; value: number | null; hint: string; color: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4" data-testid="three-way-score">
      <p className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.14em] text-subtle-foreground">
        <span aria-hidden="true" className="size-2 rounded-full" style={{ background: color }} />
        {label}
      </p>
      <p className="mt-2 font-display text-4xl leading-none tabular-nums">{value === null ? "–" : <CountUp value={value} format={(n) => `${n}%`} />}</p>
      <p className="mt-2 text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

function RepoLinks({ repos, owner }: { repos: string[]; owner: string }) {
  if (repos.length === 0) return null;
  return (
    <span className="inline-flex flex-wrap gap-x-2 gap-y-1">
      {repos.map((repo) => (
        <a
          key={repo}
          href={`https://github.com/${owner}/${repo}`}
          target="_blank"
          rel="noreferrer"
          className="font-mono text-xs text-muted-foreground underline decoration-border-strong underline-offset-2 hover:text-primary"
        >
          {repo}
        </a>
      ))}
    </span>
  );
}

function Row({ item, owner }: { item: ThreeWayRequirement; owner: string }) {
  const resume = item.resume.map((mention) => (mention.kind === "project" ? `${mention.name}${mention.repo ? ` → ${mention.repo}` : ""}` : mention.kind === "skill" ? `Skills: ${mention.name}` : "Mentioned in the text"));
  const inCode = item.status === "demonstrated";
  return (
    <li
      id={rowId(item.key)}
      tabIndex={-1}
      className="scroll-mt-24 rounded-lg px-3 py-3 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring data-[flash=true]:bg-primary-soft"
      data-testid="three-way-row"
      data-region={item.region}
    >
      <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
        <span className="font-medium">{item.name}</span>
        {item.matchedAs && item.matchedAs.toLowerCase() !== item.name.toLowerCase() && <span className="text-xs text-subtle-foreground">→ {item.matchedAs}</span>}
        {item.importance === "preferred" && <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">nice to have</span>}
      </p>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
        <dt className="font-mono uppercase tracking-wider" style={{ color: CIRCLE_COLORS.resume }}>
          Resume
        </dt>
        <dd className={cn(resume.length === 0 && "text-subtle-foreground")}>{resume.length > 0 ? resume.join(" · ") : "Not mentioned"}</dd>
        <dt className="font-mono uppercase tracking-wider" style={{ color: CIRCLE_COLORS.github }}>
          GitHub
        </dt>
        <dd className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className={cn(!inCode && "text-subtle-foreground")}>{item.note}</span>
          {inCode && <RepoLinks repos={item.repos} owner={owner} />}
          {inCode && item.matchedAs && <ProofButton target={{ technology: item.matchedAs }} />}
        </dd>
      </dl>
      <p className="mt-2 text-sm text-muted-foreground">{item.action}</p>
      {item.question && (
        <p className="mt-2 border-l-2 pl-3 text-sm italic" style={{ borderColor: REGION_COLORS.unbacked }} data-testid="three-way-question">
          “{item.question}”
        </p>
      )}
    </li>
  );
}

function RegionList({ region, items, owner }: { region: (typeof REGIONS)[number]; items: ThreeWayRequirement[]; owner: string }) {
  return (
    <section aria-labelledby={`tw-region-${region.id}`} className="rounded-xl border border-border bg-card p-4 sm:p-5" data-testid={`three-way-${region.id}`} data-print-avoid-break>
      <h4 id={`tw-region-${region.id}`} className="flex items-center gap-2 font-medium">
        <span aria-hidden="true" className="size-2.5 rounded-full" style={{ background: REGION_COLORS[region.id], boxShadow: region.id === "gap" ? "inset 0 0 0 1.5px var(--foreground)" : undefined }} />
        {region.title}
        <span className="font-mono text-xs text-subtle-foreground">{items.length}</span>
      </h4>
      <p className="mt-1 text-xs text-muted-foreground">{region.blurb}</p>
      {items.length > 0 ? (
        <ul className="-mx-3 mt-2 divide-y divide-border">
          {items.map((item) => (
            <Row key={item.key} item={item} owner={owner} />
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-subtle-foreground">Nothing here.</p>
      )}
    </section>
  );
}

export function ThreeWayResult({ result, form, jobDescription, onReset }: { result: ThreeWayMatchResult; form: FormData; jobDescription: string; onReset: () => void }) {
  const plannable = result.requirements.some((item) => item.status === "no-evidence" || item.status === "mentioned");
  const [copied, setCopied] = useState(false);
  const owner = result.username;
  const byRegion = (region: ThreeWayRegion) => result.requirements.filter((item) => item.region === region);
  const unassessable = byRegion("unassessable");
  const plotted = result.requirements.length - unassessable.length;

  async function copy() {
    await navigator.clipboard.writeText(checklistText(result)).catch(() => undefined);
    setCopied(true);
    toast("Checklist copied");
    setTimeout(() => setCopied(false), 2_000);
  }

  return (
    <div className="space-y-8" data-testid="three-way-result">
      <div className="grid gap-3 sm:grid-cols-3">
        <Score label="GitHub fit" value={result.scores.github} hint="How much of the job your public code shows." color={CIRCLE_COLORS.github} />
        <Score label="Resume coverage" value={result.scores.resume} hint="How much of the job your resume mentions." color={CIRCLE_COLORS.resume} />
        <Score label="Evidence-backed fit" value={result.scores.backed} hint="On your resume and proven in code. The number to grow." color={REGION_COLORS.proven} />
      </div>

      {plotted > 0 && (
        <div className="grid items-center gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <div className="overflow-hidden rounded-2xl border border-night-border bg-night p-3 sm:p-5">
            <Venn requirements={result.requirements} />
          </div>
          <div className="space-y-4">
            <ul className="space-y-3" aria-label="What each region means">
              {REGIONS.map((region) => (
                <li key={region.id} className="flex items-start gap-3">
                  <span
                    aria-hidden="true"
                    className="mt-1 size-3 shrink-0 rounded-full"
                    style={{ background: REGION_COLORS[region.id], boxShadow: region.id === "gap" ? "inset 0 0 0 1.5px var(--foreground)" : undefined }}
                  />
                  <p className="text-sm">
                    <span className="font-medium tabular-nums">{result.counts[region.id]}</span> <span className="font-medium">{region.title.toLowerCase()}</span>
                    <span className="block text-xs text-muted-foreground">{region.blurb}</span>
                  </p>
                </li>
              ))}
            </ul>
            <p className="text-xs text-subtle-foreground">Bigger dots are required skills. Click a dot to jump to it.</p>
            <div className="flex flex-wrap items-start gap-2" data-print-hide>
              {plannable && (
                <MakeRoadmapButton
                  username={result.username}
                  jobDescription={jobDescription}
                  source="three-way"
                  requirements={result.requirements.map((item) => ({ name: item.name, kind: item.kind, importance: item.importance, onResume: item.resume.length > 0 }))}
                />
              )}
              <Button type="button" variant="outline" size="sm" onClick={copy}>
                {copied ? <Check aria-hidden="true" className="size-4" /> : <ClipboardList aria-hidden="true" className="size-4" />}
                {copied ? "Copied" : "Copy as checklist"}
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={onReset}>
                <RotateCcw aria-hidden="true" className="size-4" />
                Try another job
              </Button>
            </div>
          </div>
        </div>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-2">
        {REGIONS.map((region) => (
          <RegionList key={region.id} region={region} items={byRegion(region.id)} owner={owner} />
        ))}
      </div>

      {unassessable.length > 0 && (
        <section aria-labelledby="tw-unassessable" data-testid="three-way-unassessable">
          <h4 id="tw-unassessable" className="font-mono text-[11px] font-normal uppercase tracking-[0.16em] text-subtle-foreground">
            {REGION_LABELS.unassessable} on GitHub · {unassessable.length}
          </h4>
          <ul className="mt-2 space-y-1 text-sm">
            {unassessable.map((item) => (
              <li key={item.key}>
                <span className="font-medium">{item.name}</span> <span className="text-muted-foreground">{item.action}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {result.counts.hidden > 0 && (
        <div className="rounded-xl border border-border p-4 sm:p-5">
          <ResumeLines form={form} username={owner} />
        </div>
      )}

      <p className="text-xs text-subtle-foreground">
        Job requirements read by {SOURCE_LABELS[result.jobSource]}
        {result.droppedRequirements > 0 ? ` (${result.droppedRequirements} not found in the text and removed)` : ""}; resume claims read by {SOURCE_LABELS[result.resumeSource]}
        {result.resumeLimited ? ", skills only" : ""}
        {result.ignoredInstructions > 0 ? `; ${result.ignoredInstructions} line${result.ignoredInstructions === 1 ? "" : "s"} addressed to AI tools ignored` : ""}. The match is
        deterministic: GitHub evidence comes only from the code, so nothing written in a resume can make a skill look proven. Neither text is stored.
      </p>
    </div>
  );
}
