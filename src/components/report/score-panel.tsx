"use client";

import { useState } from "react";
import { isRoleId, ROLE_IDS, ROLE_PRESETS, type RoleId, scoreForRole } from "@/engine/roles";
import type { AnalysisResult } from "@/types";
import { Segmented } from "@/components/ui/segmented";
import { partialNote } from "@/lib/partial-score";
import { ScoreGauge, scoreBand } from "./score-gauge";

interface ScorePanelProps {
  result: AnalysisResult;
  initialRole?: RoleId;
  /** Mirror the selected role in the URL (?role=) so share links keep it. Off for the static demo. */
  syncUrl?: boolean;
}

/** Score gauge with a role selector that re-weights the score in the browser. */
export function ScorePanel({ result, initialRole = "general", syncUrl = true }: ScorePanelProps) {
  const [role, setRole] = useState<RoleId>(initialRole);
  const roleScore = scoreForRole({ categories: result.scoring.categories, skillCoverage: result.skillCoverage }, role);
  const preset = ROLE_PRESETS[role];
  const coverage = result.evidenceCoverage;
  const analyzedDate = result.meta.analyzedAt.slice(0, 10);

  function select(next: string) {
    if (!isRoleId(next)) return;
    setRole(next);
    if (syncUrl) {
      const url = new URL(window.location.href);
      if (next === "general") url.searchParams.delete("role");
      else url.searchParams.set("role", next);
      window.history.replaceState(null, "", url);
    }
  }

  return (
    <div className="flex w-full flex-col items-center gap-3">
      <div className="w-full max-w-xs" data-print-hide>
        <Segmented label="Score for role" value={role} options={ROLE_IDS.map((id) => [id, ROLE_PRESETS[id].label] as const)} onChange={select} />
      </div>

      <ScoreGauge score={roleScore.score} />
      <p className="text-center text-sm font-medium">{scoreBand(roleScore.score)}</p>
      {result.partial && (
        <div className="max-w-xs rounded-lg bg-warning-soft px-4 py-3 text-xs" data-testid="partial-score">
          <p className="font-medium text-warning">Partial score</p>
          <p className="mt-1 text-foreground">{partialNote(result.partial)}</p>
          <a href={`/dashboard?u=${encodeURIComponent(result.profile.username)}`} className="mt-1 inline-block text-accent underline underline-offset-2" data-print-hide>
            Read GitHub again in a few minutes
          </a>
        </div>
      )}
      <div className="max-w-xs space-y-1 text-center text-xs text-muted-foreground">
        <p>Scoring {result.meta.scoringVersion} · <time dateTime={result.meta.analyzedAt}>{analyzedDate}</time></p>
        {coverage && (
          <>
            <p>{coverage.inspectedRepositories} of {coverage.eligibleRepositories} eligible repositories inspected · {coverage.sourceSampledRepositories} with source samples</p>
            {coverage.unverifiedDependencies > 0 && <p>{coverage.unverifiedDependencies} dependency claims had too little source evidence to earn points.</p>}
            {!coverage.calendarAvailable && <p>Activity estimated from repository pushes.</p>}
          </>
        )}
        <p>Limited samples and private work reduce what this score can tell you.</p>
      </div>

      {role === "general" ? (
        <p className="max-w-[16rem] text-center text-xs text-muted-foreground">Deterministic score from public GitHub data. No AI is involved in the number.</p>
      ) : (
        <div className="w-full max-w-xs text-xs" aria-live="polite">
          <p className="text-center text-muted-foreground">
            {preset.description} General score: <span className="font-mono text-foreground">{result.score}</span>.
          </p>
          <dl className="mt-3 space-y-1 border-t border-border pt-3">
            {roleScore.components.map((component) => (
              <div key={component.id} className="flex justify-between gap-3">
                <dt className="text-muted-foreground">{component.label}</dt>
                <dd className="font-mono tabular-nums">
                  {component.score}
                  <span className="text-subtle-foreground">/{component.max}</span>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </div>
  );
}
