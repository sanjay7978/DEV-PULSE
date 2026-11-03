import { CircleCheck, CircleDashed, CircleMinus, FlaskConical, Workflow } from "lucide-react";
import { ConstellationMap } from "@/components/report/constellation/constellation-map";
import type { Constellation } from "@/lib/constellation";
import { contributionCalendar } from "@/lib/contribution-levels";
import type { AnalysisResult, RequirementMatch } from "@/lib/schemas";
import { VENN } from "@/lib/three-way-match";
import { cn } from "@/lib/utils";

/*
 * Small, static previews for the landing page's feature cards. Every number,
 * repo and technology comes from the sample report; motion only plays while
 * a card is hovered (see .on-hover-* in globals.css).
 */

export function SkyPreview({ sky }: { sky: Constellation }) {
  return <ConstellationMap constellation={sky} id="bento-sky" animate={false} labels={false} className="h-full w-full" />;
}

/** Counted technologies (from manifests and configs) next to README-only mentions. */
export function EvidencePreview({ technologies }: { technologies: AnalysisResult["technologies"] }) {
  const counted = technologies.filter((technology) => technology.strength === "strong" && technology.category !== "language").slice(0, 4);
  const mentioned = technologies.filter((technology) => technology.strength === "weak").slice(0, 2);
  return (
    <ul className="space-y-1 font-mono text-xs">
      {counted.map((technology) => (
        <li key={technology.name} className="flex items-center gap-2 rounded border border-border bg-background px-2 py-1">
          <CircleCheck aria-hidden="true" className="size-3.5 shrink-0 text-primary" />
          <span className="truncate">{technology.name}</span>
          <span className="ml-auto shrink-0 text-subtle-foreground">
            {technology.repos.length} repo{technology.repos.length === 1 ? "" : "s"}
          </span>
        </li>
      ))}
      {mentioned.map((technology) => (
        <li key={technology.name} className="flex items-center gap-2 rounded border border-dashed border-border px-2 py-1 text-subtle-foreground">
          <CircleMinus aria-hidden="true" className="size-3.5 shrink-0" />
          <span className="truncate line-through">{technology.name}</span>
          <span className="ml-auto shrink-0">README only</span>
        </li>
      ))}
    </ul>
  );
}

/** The busiest original project: its technologies as layers, with its tests and CI. */
export function ProjectPreview({ project }: { project: AnalysisResult["projects"][number] | undefined }) {
  if (!project) return null;
  return (
    <div className="flex h-full flex-col gap-2 font-mono text-xs">
      <p className="truncate text-muted-foreground">
        <span className="text-subtle-foreground">repo /</span> {project.name}
      </p>
      <div className="grid flex-1 grid-cols-2 gap-1.5">
        {project.technologies.slice(0, 4).map((technology) => (
          <span key={technology} className="flex items-center justify-center truncate rounded border border-border bg-background px-2">
            {technology}
          </span>
        ))}
      </div>
      <p className="flex gap-3 text-subtle-foreground">
        <span className={cn("inline-flex items-center gap-1", project.practices.tests && "text-primary")}>
          <FlaskConical aria-hidden="true" className="size-3" /> tests
        </span>
        <span className={cn("inline-flex items-center gap-1", project.practices.ci && "text-primary")}>
          <Workflow aria-hidden="true" className="size-3" /> CI
        </span>
        <span className="ml-auto">{project.commits ?? 0} commits</span>
      </p>
    </div>
  );
}

/** The last 17 weeks of the real calendar, with the longest streak. */
export function HeatPreview({ activity, streak }: { activity: AnalysisResult["activity"]; streak: number | null }) {
  if (!activity) return <p className="text-xs text-muted-foreground">No calendar for this profile.</p>;
  const { weeks } = contributionCalendar(activity, 17);
  return (
    <div className="flex h-full flex-col justify-between gap-2">
      <div className="flex gap-[3px]" aria-hidden="true">
        {weeks.map((week, column) => (
          <div key={column} className="flex flex-col gap-[3px]">
            {week.map((cell, row) => (
              <span key={row} className="size-[11px] rounded-[2px]" style={{ background: cell ? `var(--contrib-${cell.level})` : "transparent" }} />
            ))}
          </div>
        ))}
      </div>
      {streak !== null && (
        <p className="font-mono text-xs text-muted-foreground">
          Longest streak <span className="text-foreground">{streak} days</span>
        </p>
      )}
    </div>
  );
}

const STATUS: Record<RequirementMatch["status"], { label: string; icon: typeof CircleCheck; className: string }> = {
  demonstrated: { label: "in code", icon: CircleCheck, className: "text-primary" },
  mentioned: { label: "mentioned", icon: CircleDashed, className: "text-warning" },
  "no-evidence": { label: "no evidence", icon: CircleMinus, className: "text-subtle-foreground" },
  "not-assessable": { label: "can't check", icon: CircleMinus, className: "text-subtle-foreground" },
};

/** A short sample job, matched against the sample profile by the real job-match rules. */
export function JobFitPreview({ matches }: { matches: RequirementMatch[] }) {
  return (
    <ul className="space-y-1 text-xs">
      {matches.map((match) => {
        const status = STATUS[match.status];
        const Icon = status.icon;
        return (
          <li key={match.name} className="flex items-center gap-2 rounded border border-border bg-background px-2 py-1">
            <Icon aria-hidden="true" className={cn("size-3.5 shrink-0", status.className)} />
            <span className="truncate">{match.name}</span>
            <span className={cn("ml-auto shrink-0 font-mono", status.className)}>{status.label}</span>
          </li>
        );
      })}
    </ul>
  );
}

export function VennPreview() {
  const { job, resume, github } = VENN.circles;
  const scale = 0.32;
  const labels: Array<[string, { x: number; y: number }, string]> = [
    ["Job", job, "var(--star-3)"],
    ["Resume", resume, "var(--star-5)"],
    ["GitHub", github, "var(--star-2)"],
  ];
  return (
    <svg viewBox={`0 0 ${VENN.width * scale} ${VENN.height * scale}`} className="h-full w-full" aria-hidden="true">
      {labels.map(([label, center, color]) => (
        <g key={label}>
          <circle cx={center.x * scale} cy={center.y * scale} r={VENN.radius * scale} fill={color} fillOpacity="0.08" stroke={color} strokeOpacity="0.7" strokeDasharray="4 3" className="on-hover-dash" />
        </g>
      ))}
    </svg>
  );
}

export function QuestionPreview({ question }: { question: string | undefined }) {
  return (
    <div className="flex h-full items-center gap-3">
      <span className="relative grid size-10 shrink-0 place-items-center" aria-hidden="true">
        <span className="on-hover-pulse absolute inset-0 rounded-full border border-[var(--star-4)]" />
        <span className="size-7 rounded-full bg-[var(--star-4)]/80" />
      </span>
      <p className="line-clamp-4 text-xs leading-relaxed text-muted-foreground">&ldquo;{question}&rdquo;</p>
    </div>
  );
}

export function ChatPreview({ question, sources }: { question: string; sources: string[] }) {
  return (
    <div className="space-y-2 text-xs">
      <p className="w-fit max-w-[90%] rounded-lg rounded-br-sm border border-border bg-background px-2.5 py-1.5">{question}</p>
      <div className="flex flex-wrap gap-1">
        {sources.map((source, index) => (
          <span key={source} className="rounded border border-border px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
            [S{index + 1}] {source}
          </span>
        ))}
      </div>
    </div>
  );
}
